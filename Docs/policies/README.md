# Policy Drafts

Drafts of the texts HamComms shows its members (FR-1.14, FR-21.1, FR-21.2). They are for the owner's review: they are not legal advice, and should be checked by someone qualified before the public site launches, especially if members will include people outside the United States or under 18.

| Draft | Shown | Accepted |
|---|---|---|
| [TermsOfUse.md](TermsOfUse.md) | Public page; invitation acceptance | By every member, when accepting an invitation and after each change |
| [PrivacyPolicy.md](PrivacyPolicy.md) | Public page | Not accepted; members are told when it changes |
| [EventAdministratorAgreement.md](EventAdministratorAgreement.md) | When upgrading to Event Administrator | By every Event Administrator, when upgrading and after each change |

Text in square brackets, like **[contact email]**, is for the owner to fill in. Notes for the owner are in block quotes starting **Owner:** and are removed before publishing.

When published, the texts live in the database (site settings, NFR-3.5) with a version number, so acceptances can record the version accepted (FR-1.15, FR-21.2). These files are the starting point and the record of changes.

To publish a version: finish the draft here, run `python3 tools/policy_html.py`, open the page it writes in `Docs/policies/publish/` in a browser, copy the text and paste it into the matching Administration page (**Terms of use**, **Privacy policy** or **Agreement**), then choose **Publish new version**. The script refuses a draft that still has fill-ins or owner notes.

