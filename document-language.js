(() => {
  if (new URLSearchParams(window.location.search).get("lang") !== "am") return;

  const translations = window.siteAmharic;
  if (!translations) {
    console.error("Amharic translation dictionary did not load.");
    return;
  }

  const translate = (value) =>
    translations[value] || value.replace(/ ETB$/, ` ${translations.ETB}`);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const original = node.nodeValue;
    const trimmed = original.trim();
    if (!trimmed) continue;
    const start = original.indexOf(trimmed);
    const translated = translate(trimmed);
    if (translated !== trimmed) {
      node.nodeValue =
        original.slice(0, start) +
        translated +
        original.slice(start + trimmed.length);
    }
  }

  document.querySelectorAll("[alt], [title], [aria-label]").forEach((element) => {
    ["alt", "title", "aria-label"].forEach((attribute) => {
      const value = element.getAttribute(attribute);
      if (value) element.setAttribute(attribute, translate(value));
    });
  });

  const cardTitle = document.title.match(/^(.*) ID Card$/);
  document.title = cardTitle
    ? `${translations["ID Card"]} ${cardTitle[1]}`
    : translate(document.title);
  document.documentElement.lang = "am";
})();
