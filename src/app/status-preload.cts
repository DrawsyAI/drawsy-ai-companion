import { ipcRenderer } from "electron";
import type { StatusView } from "./status-window.js";

// Sandboxed preload only. No Node or messaging APIs are exposed to the page.
const paths = {
  out: "M6 18 18 6M7 6h11v11",
  next: "m9 6 6 6-6 6",
  back: "M20 12H4m7-7-7 7 7 7",
  refresh: "M20 10a8 8 0 1 0-.8 6M20 4v6h-6",
  check: "m5 12 4.5 4.5L19 7"
};

function icon(name: keyof typeof paths) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS(svg.namespaceURI, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.8");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}

function button(action: string, text: string, glyph?: keyof typeof paths) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = text;
  if (glyph) {
    if (glyph === "back" || glyph === "refresh") element.prepend(icon(glyph));
    else element.append(icon(glyph));
  }
  element.addEventListener("click", () => ipcRenderer.send("status:action", action));
  return element;
}

function logo(id: string) {
  const image = document.createElement("img");
  image.src = id + (id === "deepseek" || id === "codex" ? ".png" : ".svg");
  image.alt = "";
  return image;
}

function render(view: StatusView, ids: string[]) {
  const main = document.querySelector("main")!;
  const actions = document.querySelector<HTMLElement>("#actions")!;
  const footer = document.querySelector("footer")!;
  const description = document.querySelector("#description")!;
  const error = document.querySelector<HTMLElement>("#error")!;
  const restoreFocus = document.activeElement?.matches("button:focus-visible");
  main.classList.toggle("details", !!view.agents);
  document.querySelector<HTMLElement>("#art")!.hidden = !!view.agents;
  document.querySelector<HTMLElement>("#success")!.hidden = !view.connected;
  document.querySelector("h1")!.textContent = view.title;
  description.replaceChildren();
  for (const [index, text] of view.description.split("**").entries()) {
    if (index % 2) {
      const strong = document.createElement("strong");
      strong.textContent = text;
      description.append(strong);
    } else description.append(text);
  }
  error.hidden = !view.error;
  error.textContent = view.error ?? "";
  actions.replaceChildren();
  footer.replaceChildren();
  footer.hidden = !view.footer;
  if (view.spinner) {
    const spinner = document.createElement("span");
    spinner.className = "spinner";
    spinner.textContent = view.spinner;
    actions.append(spinner);
  }
  if (view.primary) {
    const primary = view.primary === "agents" ? button("agents", "Set up an agent", "next")
      : view.primary === "scan" || view.primary === "restart" ? button(view.primary, "Try again", "refresh")
      : button(view.primary, "Open Drawsy AI", "out");
    primary.className = "primary";
    actions.append(primary);
    if (view.primary === "agents") actions.append(button("sparx", "Use Sparx", "next"));
  }
  for (const agent of view.agents ?? []) {
    const row = document.createElement("div");
    row.className = "row";
    const name = document.createElement("span");
    name.append(logo(agent.id), agent.name);
    row.append(name);
    if (agent.installed) {
      const detected = document.createElement("span");
      detected.className = "detected";
      detected.append(icon("check"), "Detected");
      if (agent.version) detected.title = "v" + agent.version;
      row.append(detected);
    } else {
      const setup = button(agent.id, "Setup guide", "out");
      setup.setAttribute("aria-label", "Setup guide for " + agent.name);
      row.append(setup);
    }
    actions.append(row);
  }
  const back = button("back", "Back", "back");
  const check = button("scan", "Check again", "refresh");
  switch (view.footer) {
    case "all": {
      const all = button("agents", "");
      all.className = "all";
      const logos = document.createElement("span");
      logos.className = "logos";
      logos.append(...ids.map(logo));
      const label = document.createElement("span");
      label.append(ids.length + " local agents", icon("next"));
      all.append(logos, label);
      footer.append(all);
      break;
    }
    case "retry": footer.append("Already installed one?", check); break;
    case "web": footer.append("Web canvas available", button("web", "Open Drawsy AI", "out")); break;
    case "back": footer.append(back); break;
    case "agents": footer.append(back, check); break;
    case "browser": footer.append(back, button("waiting", "Browser didn’t open?")); break;
  }
  if (restoreFocus) (actions.querySelector<HTMLButtonElement>(".primary") ?? footer.querySelector("button") ?? actions.querySelector("button"))?.focus();
}

window.addEventListener("DOMContentLoaded", () => {
  const copy = document.querySelector<HTMLElement>("#copy")!;
  const section = document.querySelector("section")!;
  const footer = document.querySelector("footer")!;
  const fit = new ResizeObserver(() => {
    const style = getComputedStyle(section);
    // Preserve fractional CSS pixels at Windows display scales like 125% or 150%.
    const height = copy.getBoundingClientRect().height + footer.getBoundingClientRect().height
      + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    ipcRenderer.send("status:height", Math.ceil(height) + 1);
  });
  fit.observe(copy);
  fit.observe(footer);
  ipcRenderer.on("status:view", (_event, view: StatusView, ids: string[]) => render(view, ids));
  window.addEventListener("keydown", event => {
    if (event.key === "Escape") ipcRenderer.send("status:action", "back");
  });
});
