using System;
using System.Net;
using System.Threading.Tasks;
using EPiServer;
using EPiServer.Core;
using EPiServer.Find;
using EPiServer.Find.Api;
using EPiServer.Find.Cms;
using EPiServer.Framework;
using EPiServer.Shell.Services.Rest;
using Microsoft.AspNetCore.Mvc;
using Newtonsoft.Json.Linq;

namespace EPiCode.InspectInIndex
{
    [RestStore("inspectinindexstore")]
    public class InspectInIndexStore : RestControllerBase
    {
        private readonly IContentLoader _contentLoader;
        private readonly IContentIndexer _contentIndexer;
        private readonly IClient _client;
        private readonly LanguageRoutingFactory _languageRoutingFactory;

        public InspectInIndexStore(IContentLoader contentLoader, IContentIndexer contentIndexer, IClient client, LanguageRoutingFactory languageRoutingFactory)
        {
            _contentLoader = contentLoader;
            _contentIndexer = contentIndexer;
            _client = client;
            _languageRoutingFactory = languageRoutingFactory;
        }

        [HttpGet]
        public async Task<ActionResult> Get(ContentReference id)
        {
            var content = _contentLoader.Get<IContent>(id);
            return await IndexedDocument(content, id.ToString());
        }

        [HttpPost]
        public async Task<ActionResult> Post([FromBody] IndexInputModel inputModel)
        {
            Validator.ThrowIfNull("inputModel", inputModel);
            Validator.ThrowIfNull("reference", inputModel.Reference);

            var contentReference = ContentReference.Parse(inputModel.Reference);

            var content = _contentLoader.Get<IContent>(contentReference);
            await _contentIndexer.IndexAsync(content);

            return await IndexedDocument(content, inputModel.Reference);
        }

        public async Task<ActionResult> Delete(ContentReference id)
        {
            var content = _contentLoader.Get<IContent>(id);
            await _contentIndexer.DeleteAsync(content);

            return Json("");
        }

        /// <summary>
        /// Fetches the raw indexed document for the content from the Find index.
        /// Returns { id: string, found: bool, version: number, source: {...} } as JSON.
        /// An index or delete can take a few seconds to be visible, so the view polls this and
        /// uses the version to tell when a reindex has been applied.
        /// </summary>
        /// <param name="storeId">The id the CMS store asked for; the store expects it back as "id".</param>
        private async Task<ActionResult> IndexedDocument(IContent content, string storeId)
        {
            var typeName = content.GetOriginalType().FullName.Replace('.', '_');
            var indexId = content.GetIndexId();
            var languageRouting = GetLanguageRouting(content);

            var response = new JObject { ["id"] = storeId, ["found"] = false };

            try
            {
                var command = _client.NewCommand(context => new GetCommand<JObject>(context, _client.DefaultIndex, typeName, indexId));
                if (languageRouting != null)
                {
                    command.LanguageRouting = languageRouting;
                }

                // Search & Navigation caches identical GET requests for about a minute, so the view would
                // show an index or delete late. A unique preference makes every request bypass that cache.
                command.Preference = Guid.NewGuid().ToString("N");

                var result = await command.ExecuteAsync();
                if (result != null && result.Exists)
                {
                    response["found"] = true;
                    response["version"] = result.Version;
                    response["source"] = result.Source;
                }
            }
            catch (ServiceException ex) when (ex.InnerException is WebException { Response: HttpWebResponse { StatusCode: HttpStatusCode.NotFound } }
                                              || ex.Message.Contains("404"))
            {
                // Not in index
            }

            // The view polls this while waiting for the index to update.
            Response.Headers["Cache-Control"] = "no-store";
            return Content(response.ToString(), "application/json");
        }

        private LanguageRouting GetLanguageRouting(IContent content)
        {
            var locale = content as ILocale;

            if (locale == null)
            {
                return null;
            }

            return _languageRoutingFactory.CreateLanguageRouting(locale);
        }
    }

    public class IndexInputModel
    {
        public string Reference { get; set; }
    }
}
