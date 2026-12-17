// Stuff that's shared between all containers
const MAC_ADDON_ID = "@testpilot-containers";
const canceledRequests = {};
let extensionSettings = {};

// Used in Globals.shouldCancelEarly
function cancelRequest (tab, options) {
  // we decided to cancel the request at this point, register canceled request
  canceledRequests[tab.id] = {
    requestIds: {
      [options.requestId]: true
    },
    urls: {
      [options.url]: true
    }
  };

  // since webRequest onCompleted and onErrorOccurred are not 100% reliable
  // we register a timer here to cleanup canceled requests, just to make sure we don't
  // end up in a situation where certain urls in a tab.id stay canceled
  setTimeout(() => {
    if (canceledRequests[tab.id]) {
      delete canceledRequests[tab.id];
    }
  }, 2000);
}

async function loadExtensionSettings () {
  extensionSettings = await browser.storage.sync.get();
  if (extensionSettings.whitelist === undefined){
 	extensionSettings.whitelist = "";
  }
  if (extensionSettings.allowlist === undefined){
 	extensionSettings.allowlist = "";
  }
}

function isHttpUrl (url) {
  try {
    const parsedUrl = new URL(url);
    return parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:";
  } catch (e) {
    return false;
  }
}

// The page the navigation was started from, used as the Back entry of a tab
// that has to be moved into another container.
function navigationOriginUrl (options) {
  for (let candidate of [options.documentUrl, options.originUrl]) {
    if (isHttpUrl(candidate) && candidate !== options.url) {
      return candidate;
    }
  }
  return null;
}

// Global functions for each container to invoke
Globals = {
  loadExtensionSettings: loadExtensionSettings,

  // A tab can not change its container, and Firefox has no API to carry a
  // tab's session history into a new tab
  // (https://bugzilla.mozilla.org/show_bug.cgi?id=1302697). Every container
  // switch therefore creates a new tab, which used to leave the user without a
  // working Back button. Instead of loading the destination directly, load it
  // on top of the history-shim page: the shim keeps a real Back entry that
  // points at the page the navigation came from.
  containerTabUrl: function containerTabUrl (targetUrl, options = {}) {
    const backUrl = navigationOriginUrl({...options, url: targetUrl});
    if (!backUrl) {
      // Nothing to go back to (typed URL, new tab, browser internal page).
      return targetUrl;
    }
    const params = new URLSearchParams({target: targetUrl, back: backUrl});
    return `${browser.runtime.getURL("history-shim.html")}?${params.toString()}`;
  },

  getMACAssignment: async function getMACAssignment (url) {
    try {
      const assignment = await browser.runtime.sendMessage(MAC_ADDON_ID, {
        method: "getAssignment",
        url
      });
      return assignment;
    } catch (e) {
      return false;
    }
  },

  shouldCancelEarly: function shouldCancelEarly (tab, options) {
    // we decided to cancel the request at this point
    if (!canceledRequests[tab.id]) {
      cancelRequest(tab, options);
    } else {
      let cancelEarly = false;
      if (canceledRequests[tab.id].requestIds[options.requestId] ||
          canceledRequests[tab.id].urls[options.url]) {
        // same requestId or url from the same tab
        // this is a redirect that we have to cancel early to prevent opening two tabs
        cancelEarly = true;
      }
      // register this requestId and url as canceled too
      canceledRequests[tab.id].requestIds[options.requestId] = true;
      canceledRequests[tab.id].urls[options.url] = true;
      if (cancelEarly) {
        return true;
      }
    }
    return false;
  }
}
