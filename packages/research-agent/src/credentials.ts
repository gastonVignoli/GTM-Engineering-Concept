/** Turns the SDK's "no credentials" stack trace into one clear instruction. Import first in CLI entry points. */
process.on("uncaughtException", (err) => {
  if (err?.name === "CredentialsError" || /Could not resolve authentication method/.test(String(err?.message))) {
    console.error(
      "\nNo Claude credentials found.\n" +
        "Add ANTHROPIC_API_KEY=... to the .env file at the repo root (key from platform.claude.com -> API keys),\n" +
        "or sign in with `ant auth login`. See docs/live-setup.md, section 1.\n",
    );
  } else {
    console.error(err);
  }
  process.exit(1);
});
