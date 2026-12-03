# Security policy

## Supported versions

Security fixes are made in the latest 2.x release. Update to it before reporting a problem.

| Version | Supported |
|---------|-----------|
| 2.x (latest) | Yes |
| Older | No |

## Reporting a vulnerability

Please don't report security problems in public issues.

Report them privately through GitHub: on the repository's **Security** tab, choose **Report a vulnerability**. Describe the problem, the versions of InspectInIndex, Optimizely CMS and Search & Navigation, and how to reproduce it.

We'll answer as soon as we can, and tell you when a fix is released.

## How access is controlled

- Only users who meet the module's authorization policy can open the view or call its server endpoints. By default these are users in the Administrators, CmsAdmins or WebAdmins role; see the README for how to change the policy.
- Seeing a document needs Read access to the content. Index, Reindex and Delete need Publish access.
