// Float the avatar panel over every page in the session: a detached popup
// in the bottom-right corner, open for as long as the session runs.
browser.browserAction.setPopupStyles({
    backgroundColor: "#FFFFFF40",
    borderRadius: "20px",
});
browser.browserAction.resizePopup(340, 600);
browser.browserAction.setPopupPosition({ bottom: "24px", right: "24px" });
if (browser.browserAction.detachPopup) {
    browser.browserAction.detachPopup();
}
// keepOpen: clicking the co-browsed page must not close (and so drop) the call
browser.browserAction.openPopup(true);
