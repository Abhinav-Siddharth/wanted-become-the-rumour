"""Strict unslop and Kaggle word-count verifier."""
import re
import sys

BANNED = [
    r"\badditionally\b", r"\bcrucial\b", r"\bdelve\b", r"\benhance\b",
    r"\bfoster\b", r"\blandscape\b", r"\bpivotal\b", r"\bshowcase\b",
    r"\btestament\b", r"\bunderscore\b", r"\bvibrant\b", r"\btapestry\b",
    r"\bsymphony\b", r"\bethereal\b", r"\bvisceral\b", r"\barcane\b",
    r"\bnewfound\b", r"\bseamless\b", r"\belevate\b", r"\bserves as\b",
    r"\bstands as\b", r"\bboasts\b", r"\bfeatures\b", r"\butilize\b",
    r"\bleverage\b", r"\bnot just\b", r"\bmore than just\b",
    r"\bless about\b", r"\bsubstrate\b", r"\bparadigm\b", r"\bharness\b",
    r"\bflywheel\b", r"\bnorth star\b",
]

def check_file(path, max_words=None):
    with open(path, "r", encoding="utf-8") as f:
        text = f.read()
    issues = []
    # Strip fenced code blocks, inline code, markdown links, and URLs before prose checks
    prose = re.sub(r"```.*?```", "", text, flags=re.S)
    prose_no_links = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", prose)
    prose_no_code = re.sub(r"`[^`]*`", "", prose_no_links)
    prose_no_urls = re.sub(r"https?://\S+", "", prose_no_code)

    for ch, name in [("\u2014", "em dash"), ("\u2013", "en dash")]:
        if ch in prose_no_urls:
            issues.append(f"Contains {name}: {prose_no_urls.count(ch)}x")
    if " - " in prose_no_urls:
        issues.append(f"Contains spaced hyphen dash ' - ': {prose_no_urls.count(' - ')}x")
    if "(" in prose_no_urls or ")" in prose_no_urls:
        issues.append(f"Contains prose parentheses: {prose_no_urls.count('(')} open / {prose_no_urls.count(')')} close")
    # Smart quotes
    for ch, name in [("\u201c", "curly open quote"), ("\u201d", "curly close quote"), ("\u2018", "curly apostrophe"), ("\u2019", "curly apostrophe")]:
        if ch in prose_no_urls:
            issues.append(f"Contains {name}")
    # Check banned words
    lower = prose_no_urls.lower()
    for pat in BANNED:
        hits = re.findall(pat, lower)
        if hits:
            issues.append(f"Banned pattern '{pat}': {len(hits)}x")
    # Words count (Kaggle counts markdown prose words)
    words = len(re.findall(r"\S+", text))
    print(f"[{path}] words={words}" + (f" / max={max_words}" if max_words else ""))
    if max_words and words > max_words:
        issues.append(f"Exceeds max words: {words} > {max_words}")
    if issues:
        for iss in issues:
            print(f"  FAIL: {iss}")
        return False
    print("  PASS: unslop clean")
    return True

if __name__ == "__main__":
    ok = True
    for arg in sys.argv[1:]:
        if ":" in arg:
            p, m = arg.split(":", 1)
            ok = check_file(p, int(m)) and ok
        else:
            ok = check_file(arg) and ok
    sys.exit(0 if ok else 1)
