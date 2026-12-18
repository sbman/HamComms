"""Turns the policy drafts in Docs/policies/ into pages ready to copy into the
editor on Administration › Terms of use, › Privacy policy and › Agreement.

    python3 tools/policy_html.py

Writes Docs/policies/publish/<name>.html (not committed). Open one in a
browser, select the policy text, copy, and paste it into the editor, then
choose Publish new version. The editor accepts headings, paragraphs, lists,
bold, italics and links, but not tables (the sanitizer's allow list,
apps/api/src/lib/sanitize.ts), so tables become lists. The title and version
line are left out: the app shows those itself.
"""

import html
import pathlib
import re

import markdown

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'Docs' / 'policies'
OUT = SOURCE / 'publish'
# Draft file name: (title, the page's name in the Administration menu)
POLICIES = {
    'TermsOfUse': ('Terms of use', 'Terms of use'),
    'PrivacyPolicy': ('Privacy policy', 'Privacy policy'),
    'EventAdministratorAgreement': ('Event Administrator agreement', 'Agreement'),
}


def cells(row: str) -> list[str]:
    return [c.strip() for c in row.strip().strip('|').split('|')]


def tables_to_lists(text: str) -> str:
    """Each table row becomes a list item: **first cell**: second cell (third)."""
    out, lines, i = [], text.splitlines(), 0
    while i < len(lines):
        if lines[i].lstrip().startswith('|') and i + 1 < len(lines) and re.match(r'^\s*\|[\s:|-]+\|\s*$', lines[i + 1]):
            i += 2  # skip the header row and its separator
            while i < len(lines) and lines[i].lstrip().startswith('|'):
                c = cells(lines[i])
                first = c[0] if c[0].startswith('**') else f'**{c[0]}**'
                item = f'- {first}: {c[1]}' if len(c) > 1 else f'- {first}'
                if len(c) > 2:
                    item += f' ({c[2][0].lower() + c[2][1:]})'
                out.append(item)
                i += 1
            continue
        out.append(lines[i])
        i += 1
    return '\n'.join(out)


def body_html(name: str) -> str:
    text = (SOURCE / f'{name}.md').read_text()
    text = re.sub(r'^# .*\n+', '', text, count=1)  # the title
    text = re.sub(r'^Version .*\n+', '', text, count=1)  # the version line
    if '**[' in text or '> **Owner' in text:
        raise ValueError(f'{name}.md still has fill-ins or owner notes; finish it first.')
    return markdown.markdown(tables_to_lists(text), extensions=['sane_lists'])


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for name, (title, menu) in POLICIES.items():
        try:
            body = body_html(name)
        except ValueError as problem:
            print(f'Skipped: {problem}')
            continue
        page = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{html.escape(title)}: text to publish</title>
<style>body{{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem}}
.note{{background:#fff4d6;border:1px solid #d9b44a;padding:.75rem 1rem;margin-bottom:2rem}}</style></head>
<body><div class="note">Copy everything below this box (from the first paragraph to the end) and paste it into
<b>Administration › {html.escape(menu)}</b> › Write a new version, then choose <b>Publish new version</b>.</div>
{body}
</body></html>
"""
        (OUT / f'{name}.html').write_text(page)
        print(f'Wrote {OUT / name}.html')


if __name__ == '__main__':
    main()
