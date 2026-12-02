// Driving the game's choice menu (src/bench/ui/choice-menu.mjs) from a browser check, as a
// player does: open the menu, press the option. The menu is the game's own, never the system's
// pop-up list, so there is no selectOption to call.

/** The menu whose button is named `label` (its aria-label), or any menu inside `scope`. */
export function menuNamed(scope, label) {
  return label
    ? scope.locator(
        `.choice-menu:has(> .choice-trigger[aria-label="${label}"])`,
      )
    : scope.locator(".choice-menu");
}

/** Opens `menu` (a locator of one choice menu) and presses the option whose value is `value`. */
export async function choose(menu, value) {
  await menu.locator(".choice-trigger").click();
  await menu.locator(`.choice-option[data-value="${String(value)}"]`).click();
}

/** Opens `menu` and presses its option number `index` (0 first). */
export async function chooseIndex(menu, index) {
  await menu.locator(".choice-trigger").click();
  await menu.locator(".choice-option").nth(index).click();
}

/** The value of each option `menu` offers, in order (opens and closes it). */
export async function optionValues(menu) {
  return menu
    .locator(".choice-option")
    .evaluateAll((nodes) => nodes.map((n) => n.dataset.value));
}
