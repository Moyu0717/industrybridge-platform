# IndustryBridge for Jira: privacy policy

Last updated: 22 December 2026

**What the app reads.** When a user clicks "Find experts" (or asks the Rovo agent), the app reads the summary and
description of that one Jira issue, with the user's own Jira permissions.

**Where it goes.** That text is sent once to the IndustryBridge expert search (a Supabase Edge Function at
iobdfmahakcpimtktvbv.supabase.co) to find matching experts. It is marked confidential, so it is only processed by
AI embedding providers that do not train on customer data. The app does not store the issue text, user account IDs
or any other personal data, and does not cache data for longer than the request.

**What it writes.** Only when the user clicks "Add shortlist to issue", the app posts one comment on that issue.

**Expert data.** Expert results come from public research profiles (e.g. OpenAlex). No contact details are returned.

**Contact.** Questions: open an issue at https://github.com/Moyu0717/IndustryBridge/issues
