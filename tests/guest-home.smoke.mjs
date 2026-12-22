import { equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

// Run with node --test tests/guest-home.smoke.mjs against a local Next.js server
// on port 3417, with sign-in enabled using test settings and a local database.
test("the guest homepage renders the GitHub sign-in link with its tooltip", async () => {
  const response = await fetch("http://127.0.0.1:3417/", {
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  equal(response.status, 200);

  const window = new Window();
  const document = new window.DOMParser().parseFromString(await response.text(), "text/html");
  const link = document.querySelector('a[href="/auth/github"]');
  ok(link, "Expected a GitHub sign-in link");
  const descriptionId = link.getAttribute("aria-describedby");
  ok(descriptionId, "Expected the link to reference its tooltip");
  equal(document.getElementById(descriptionId)?.getAttribute("role"), "tooltip");
});
