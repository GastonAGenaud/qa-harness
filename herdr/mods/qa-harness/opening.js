// Brand animation when a persona's terminal opens: The Virginia mark, the "QA Harness" wordmark and
// the blue → violet → cyan gradient. It lasts a little over a second, does not take the keyboard and
// closes itself; a click skips it. QA_HARNESS_ANIMATION=0 at install time turns it off.

import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, closeOverlay, checking } from "herdr";
import { C, MOD, OPENING, gradient, text } from "./kit.js";

const { width: W, height: H, ms: MS } = OPENING;
const SPLIT = Math.round(W * 0.55); // violet sits at 55% of the brand gradient

const close = () => { const id = props()?.overlay; if (id) closeOverlay(id); };

export default class Opening {
  init(pr, cx) {
    this.persona = pr.persona || "";
    this.phase = 0;
    if (checking()) return;
    // Transitions animate the changes made after the first paint.
    cx.timer.after(40, (cx) => { this.phase = 1; cx.notify(); });
    cx.timer.after(360, (cx) => { this.phase = 2; cx.notify(); });
    cx.timer.after(MS, () => close());
  }

  render(_cx) {
    const f = this.phase;
    const ease = (ms) => ({ duration: ms, easing: "ease-out" });
    return div().id("qa-opening").w(W).h(H).relative().overflow_hidden().rounded(16).bg(C.violet).cursor_pointer()
      .on_click(() => close())
      .child(div().absolute().left(0).top(0).w(SPLIT).h(H).child(gradient(C.blue, C.violet, 90)))
      .child(div().absolute().left(SPLIT).top(0).w(W - SPLIT).h(H).child(gradient(C.violet, C.cyan, 90)))
      .child(h_flex().absolute().top(52).left(0).right(0).justify_center().gap(14).items_center()
        .child(div().flex_none().size(64).rounded(16).bg(C.canvas).flex().items_center().justify_center()
          .opacity(f >= 1 ? 1 : 0).transition("opacity", ease(380))
          .child(image(`${MOD}/brand/logo-mark-128.png`).w(48).h(48)))
        .child(v_flex().flex_none().opacity(f >= 2 ? 1 : 0).transition("opacity", ease(380))
          .child(text("QA Harness", 28, C.white, 800).line_height(1.1))
          .child(text("by The Virginia", 11, "#fffffacc", 600))))
      .child(div().absolute().left(0).right(0).top(140).flex().justify_center().opacity(f >= 2 ? 1 : 0)
        .transition("opacity", ease(380))
        .child(text(this.persona, 13, C.white, 600)))
      .child(div().absolute().left(0).bottom(0).h(4).w(f >= 1 ? W : 0).bg("#fffffacc")
        .transition("width", { duration: MS - 150, easing: "linear" }));
  }
}
