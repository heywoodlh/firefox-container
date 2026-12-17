// A tab can not change its container, so a container switch always creates a
// new tab. Firefox has no API to move session history between tabs
// (https://bugzilla.mozilla.org/show_bug.cgi?id=1302697), so the new tab is
// opened here first and the destination is pushed on top of this page. That
// gives the tab a real Back entry pointing at the page the navigation came
// from.
//
// First load: push the destination, so the Back button stays enabled.
// Loaded again through Back: reopen the previous page; the container
// listeners in the background then put this tab into the container that
// belongs to it.
const PRIMED_KEY = "container-history-shim-primed";

const params = new URLSearchParams(window.location.search);
const targetUrl = params.get("target");
const backUrl = params.get("back");

function isHttpUrl (url) {
  try {
    const parsedUrl = new URL(url);
    return parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:";
  } catch (e) {
    return false;
  }
}

function storedPrimed () {
  try {
    return window.sessionStorage.getItem(PRIMED_KEY) === "1";
  } catch (e) {
    return false;
  }
}

function storePrimed (value) {
  try {
    if (value) {
      window.sessionStorage.setItem(PRIMED_KEY, "1");
    } else {
      window.sessionStorage.removeItem(PRIMED_KEY);
    }
  } catch (e) {}
}

function handleNavigation (returning) {
  if (!isHttpUrl(targetUrl)) {
    return;
  }
  if (returning || storedPrimed()) {
    storePrimed(false);
    if (isHttpUrl(backUrl)) {
      window.location.replace(backUrl);
    }
    return;
  }
  storePrimed(true);
  // Wait for this page to finish loading before navigating away: a navigation
  // started while the tab's first document is still loading replaces the
  // initial (temporary) session history entry instead of pushing on top of it,
  // which would leave the tab without a Back entry again.
  const navigate = () => window.location.assign(targetUrl);
  if (document.readyState === "complete") {
    setTimeout(navigate, 0);
  } else {
    window.addEventListener("load", () => setTimeout(navigate, 0), {once: true});
  }
}

const navigationEntry = window.performance.getEntriesByType
  ? window.performance.getEntriesByType("navigation")[0]
  : null;
handleNavigation(Boolean(navigationEntry && navigationEntry.type === "back_forward"));

window.addEventListener("pageshow", (event) => {
  // Restored from the back/forward cache, so the code above did not run again.
  if (event.persisted) {
    handleNavigation(true);
  }
});
