"""make.fun entry: "A Wizard's Apology Note to a Houseplant".

Writes one apology note (at most 500 characters) to entry.txt.

Head line, kept local until the final minutes so it cannot be
copied. It led the first writing round and both high-effort elite
pools: three hours of Speak with Plants spent on the wizard's
divorce, and the basil only ever got to mention a single bee.
"""

import os

TEXT = """Dear Basil,

I'm sorry I cast Speak with Plants and spent all three hours of the enchantment telling you about my divorce.

I was halfway up the stairs when I heard, in the last few seconds of the spell, "I had a day, too."

I've sold my second-best wand to buy us another three hours. The kettle's on. You were saying, just before I cut you off, that a bee came in.

Was it the one you knew?

Yours,
Edwin"""


def write_entry():
    """Write the note to $MAKEFUN_OUTPUT_DIR/entry.txt."""
    out_dir = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "entry.txt")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(TEXT)
    return path


def main():
    path = write_entry()
    print("wrote entry to " + path)
    return path


if __name__ == "__main__":
    main()
