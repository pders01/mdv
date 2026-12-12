"""Reproduce the offline corpus from the published 0.29-gfm HTML on stdin."""
import hashlib
import html
import json
import re
import sys

page = sys.stdin.buffer.read()
if hashlib.sha256(page).hexdigest() != "b153d814fdfc8624bb6da7449162c1cd707a637f7d1c1b636eb44b9cf63fa220":
    sys.exit("Published GFM page changed: review the examples and extraction rules.")
page = page.decode("utf-8")


def decode(source):
    # Remove the publisher's presentation before decoding exactly one layer.
    return html.unescape(source.replace('<span class="space"> </span>', " ").replace("→", "\t"))


examples = []
for match in re.finditer(
    r'<span class="number">[^<]*</span>([^<\n]+)\n</h\d>|'
    r'<div class="example" id="example-(\d+)">.*?'
    r'<pre><code class="language-markdown">(.*?)</code></pre>.*?'
    r'<pre><code class="language-html">(.*?)</code></pre>',
    page, re.S,
):
    if match[1]:
        section = match[1]
        continue
    examples.append(dict(
        markdown=decode(match[3]),
        html=decode(match[4]),
        example=int(match[2]),
        start_line=page.count("\n", 0, match.start()) + 1,
        end_line=page.count("\n", 0, match.end()) + 1,
        section=section,
    ))

if [item["example"] for item in examples] != list(range(1, 678)):
    sys.exit("Expected every published example in order.")
print(json.dumps(examples, ensure_ascii=False, indent=2))
