import re

with open(r'C:\Progect\BigSochi\apps\web\content\seed\articlesA.ts', encoding='utf-8') as f:
    content = f.read()

# Split on the comment markers that delimit each article block
blocks = re.split(r'// [-]+\n  // \d+\.', content)

results = []
for block in blocks[1:]:
    slug_match = re.search(r"slug:\s*'([^']+)'", block)
    slug = slug_match.group(1) if slug_match else '?'
    texts = re.findall(r"text:\s*'((?:[^'\\]|\\.)*)'", block, re.DOTALL)
    titles = re.findall(r"(?:title|excerpt):\s*'((?:[^'\\]|\\.)*)'", block, re.DOTALL)
    items = re.findall(r"'((?:[^'\\]|\\.){30,})'", block)
    combined = ' '.join(texts + titles + items)
    words = len(combined.split())
    results.append((slug, words))

import sys
for slug, words in results:
    reading = round(words / 180)
    sys.stderr.write(f"{slug}: {words} words (readingMinutes={reading})\n")
