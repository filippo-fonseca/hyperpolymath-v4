// Opens the site, or says so when there is no internet.
const say = document.getElementById("say");
const again = document.getElementById("again");

async function dial() {
  say.textContent = "Dialing...";
  again.hidden = true;
  try {
    await fetch(`${window.SITE}/manifest.webmanifest`, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(15000) });
    window.location.replace(`${window.SITE}/login`);
  } catch {
    say.textContent = "No dial tone. Check your internet connection.";
    again.hidden = false;
  }
}

again.addEventListener("click", dial);
window.addEventListener("online", dial);
dial();
