# Security policy

## Reporting a vulnerability

Report it privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Please don't open a public issue for it. If you can't use GitHub, email jacob@jacoboakley.uk.

Include what you found, the steps to reproduce it, and what it lets someone do. You will get a first reply within 7 days. A confirmed problem is fixed in the next release and credited to you unless you'd rather not be.

## Scope

Wordwise runs inside the Word task pane. It checks document text in the panel and doesn't send it anywhere. The panel loads Microsoft's `office.js` from Microsoft's servers, as every Office add-in must.

In scope: the code in this repository, and the built add-in as served by the `Dockerfile` and `nginx.conf`.

Out of scope: Microsoft Word and Office.js themselves, and a deployment's own hosting, DNS or TLS.

## Supported versions

Only the latest release gets fixes.
