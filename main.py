"""make.fun entry: "A Wizard's Apology Note to a Houseplant".

Writes one apology note (at most 500 characters) to entry.txt.

Second seed, submitted first as the visible entry while the head
line stays local until the final minutes. It came out of the first
writing round and held up in the high-effort elite pool: the peace
lily was never an oracle, it was thirsty, and Edith knew all along.
"""

import os

TEXT = """Dear Peace Lily,

I'm sorry I mistook you for an oracle. Every Sunday I'd ask if I ought to propose to Edith, and every Sunday you'd faint dead away.

This morning I caught Edith watering you on her way out. Apparently she does this every Sunday just after I leave for the Council of Wizards.

I've put you in a bigger pot with a saucer of your own.

I asked Edith.

She said, "I thought we were waiting for the lily."

Yours,
Oswin"""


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
