using System;
using System.Net;
using System.Threading.Tasks;
using EPiServer;
using EPiServer.Core;
using EPiServer.Find;
using EPiServer.Find.Api;
using EPiServer.Find.Cms;
using EPiServer.Framework;
using EPiServer.Security;
using EPiServer.Shell.Services.Rest;
using Microsoft.AspNetCore.Mvc;
using Newtonsoft.Json.Linq;

namespace EPiCode.InspectInIndex
{
    /// <summary>
    /// Reads, indexes and deletes the Search &amp; Navigation document for a content item.
    /// Who may use the store at all is decided by the module's authorization policy (see module.config).
    /// On top of that, viewing needs Read access to the content, and Index or Delete needs Publish access,
    /// the same access an editor needs to change the index by publishing.
    /// </summary>
    [RestStore("inspectinindexstore")]
    public class InspectInIndexStore : RestControllerBase
    {
        private const AccessLevel ViewAccess = AccessLevel.Read;
        private const AccessLevel ChangeAccess = AccessLevel.Publish;

        private readonly IContentLoader _contentLoader;
        private readonly IContentIndexer _contentIndexer;
        private readonly IClient _client;
        private readonly LanguageRoutingFactory _languageRoutingFactory;
        private readonly IContentAccessEvaluator _contentAccessEvaluator;

        public InspectInIndexStore(IContentLoader contentLoader, IContentIndexer contentIndexer, IClient client,
            LanguageRoutingFactory languageRoutingFactory, IContentAccessEvaluator contentAccessEvaluator)
        {
            _contentLoader = contentLoader;
            _contentIndexer = contentIndexer;
            _client = client;
            _languageRoutingFactory = languageRoutingFactory;
            _contentAccessEvaluator = contentAccessEvaluator;
        }

        // The CMS store sends the content id as "id"; ContentReference binds it with its type converter.
#pragma warning disable MVC1004
        [HttpGet]
        public async Task<ActionResult> Get(ContentReference id)
        {
            if (!TryLoad(id, out var content))
            {
                return Error(HttpStatusCode.NotFound, "The content was not found.");
            }

            if (!HasAccess(content, ViewAccess))
            {
                return Error(HttpStatusCode.Forbidden, "You don't have read access to this content.");
            }

            return await IndexedDocument(content, id.ToString());
        }

        [HttpPost]
        public async Task<ActionResult> Post([FromBody] IndexInputModel inputModel)
        {
            Validator.ThrowIfNull("inputModel", inputModel);
            Validator.ThrowIfNull("reference", inputModel.Reference);

            if (!ContentReference.TryParse(inputModel.Reference, out var contentReference) || !TryLoad(contentReference, out var content))
            {
                return Error(HttpStatusCode.NotFound, "The content was not found.");
            }

            if (!HasAccess(content, ChangeAccess))
            {
                return Error(HttpStatusCode.Forbidden, "You need publish access to this content to index it.");
            }

            await _contentIndexer.IndexAsync(content);

            return await IndexedDocument(content, inputModel.Reference);
        }

        public async Task<ActionResult> Delete(ContentReference id)
        {
            if (!TryLoad(id, out var content))
            {
                return Error(HttpStatusCode.NotFound, "The content was not found.");
            }

            if (!HasAccess(content, ChangeAccess))
            {
                return Error(HttpStatusCode.Forbidden, "You need publish access to this content to delete it from the index.");
            }

            await _contentIndexer.DeleteAsync(content);

            return Json("");
        }
#pragma warning restore MVC1004

        /// <summary>
        /// Fetches the raw indexed document for the content from the Find index.
        /// Returns { id: string, found: bool, canChange: bool, version: number, source: {...} } as JSON.
        /// An index or delete can take a few seconds to be visible, so the view polls this and
        /// uses the version to tell when a reindex has been applied.
        /// </summary>
        /// <param name="storeId">The id the CMS store asked for; the store expects it back as "id".</param>
        private async Task<ActionResult> IndexedDocument(IContent content, string storeId)
        {
            var typeName = content.GetOriginalType().FullName.Replace('.', '_');
            var indexId = content.GetIndexId();
            var languageRouting = GetLanguageRouting(content);

            var response = new JObject
            {
                ["id"] = storeId,
                ["found"] = false,
                // Lets the view disable Index and Delete for users who can't use them.
                ["canChange"] = HasAccess(content, ChangeAccess)
            };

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

            return JsonResponse(HttpStatusCode.OK, response);
        }

        private bool TryLoad(ContentReference contentReference, out IContent content)
        {
            content = null;
            if (ContentReference.IsNullOrEmpty(contentReference))
            {
                return false;
            }

            try
            {
                content = _contentLoader.Get<IContent>(contentReference);
                return content != null;
            }
            catch (ContentNotFoundException)
            {
                return false;
            }
        }

        private bool HasAccess(IContent content, AccessLevel accessLevel)
        {
            return User != null && _contentAccessEvaluator.HasAccess(content, User, accessLevel);
        }

        // Returned as a status code with a JSON body, not Forbid() or NotFound(): with cookie authentication
        // Forbid() redirects to the login page, which the view would show as a confusing error.
        private ActionResult Error(HttpStatusCode statusCode, string message)
        {
            return JsonResponse(statusCode, new JObject { ["message"] = message });
        }

        private ActionResult JsonResponse(HttpStatusCode statusCode, JObject body)
        {
            // The view polls the store while waiting for the index to update.
            Response.Headers["Cache-Control"] = "no-store";
            return new ContentResult
            {
                StatusCode = (int)statusCode,
                Content = body.ToString(),
                ContentType = "application/json"
            };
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
