# Inspect In Index #
A quick and easy way to inspect Optimizely content in the Optimizely Search and Navigation index, without having to use the Optimizely Search and Navigation Explore view.

When installed, you may select a new view called Inspect In Index. This will show the current content's raw form in the EPiServer Find Index, with the options to index, re-index or delete content from the index.

The view shows when the document was last indexed. It hides the type metadata Search & Navigation adds to every object; check **Show all data** to see it. **Copy JSON** copies the document to the clipboard.

![](https://raw.githubusercontent.com/BVNetwork/InspectInIndex/master/doc/img/iii.png)

## Compatibility ##

| InspectInIndex | Optimizely CMS | Search & Navigation (EPiServer.Find.Cms) |
|----------------|----------------|------------------------------------------|
| 2.2.x          | 12             | 16.8 or later, and 17.x                  |
| 2.1.x          | 12             | 16.8 or later, and 17.x                  |
| 2.0.x          | 12             | 16.x                                     |

After Index, Reindex or Delete, the view waits until the change shows up in Search & Navigation, which usually takes a few seconds.

See [CHANGELOG.md](CHANGELOG.md) for release notes.

## Installation ##
Run the following command in the NuGet Package Manager Console for your web site:
```
install-package EPiCode.InspectInIndex
```
You need to add the Optimizely NuGet Feed to Visual Studio (see http://nuget.optimizely.com/en/Feed/)

## Configuration ##

Add the Inspect In Index in the Startup.cs in the ConfigureServices method. Below is an example

``` 
public void ConfigureServices(IServiceCollection services)
{
...
    
	services.AddInspectInIndex();

...
}
```

By default, only users in the "Administrators", "CmsAdmins" or "WebAdmins" role have access. The policy protects both the view and the server endpoints it calls. You may override it with your own authorization policy:

``` 
 services.AddInspectInIndex(policy =>
            {
                policy.RequireRole("MyRole");
            });
```

## Access rights ##

On top of the policy, the view respects the access rights on the content:

- To see the indexed document, the user needs Read access to the content.
- To Index, Reindex or Delete, the user needs Publish access to the content, the same access needed to change the index by publishing. Without it the buttons are disabled.
