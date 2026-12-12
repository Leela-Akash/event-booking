/**
 * A promise the test settles itself, to hold a reply back for exactly as long as the test needs.
 * A timer ("reply in 150 ms") only works while the machine is fast enough to act inside it.
 */
export function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}
