# Glass redesign (approved 2026-12-30)

Approved from the clickable preview: https://claude.ai/artifact/2Gv6s26npgYMzMnpRZPz1s (private to the owner).
It keeps the Hisab Khata ink blue and fonts, and lifts that system's ban on blur.

**Why:** the owner wants the app to look professional and premium. Today every card is the same white box, so nothing leads.

**Rules**
- No gradients. "Ambient light" is flat shapes behind glass and soft shadows under cards.
- Glass only on floating parts (nav bar, plus menu) and the main card on a tab's blue header. Lists, forms and numbers sit on solid cards.
- Five text sizes: 40 main number, 24 titles and card figures, 17 rows, buttons and inputs, 14 details, 12 tab labels.
- Spacing on 8: 8 between related cards, 16 inside a card, 32 between sections. 4 is the half step.
- Corners: 12 controls, 16 cards, 24 sheets and headers.
- Alerts are amber; red stays for critical alerts, losses and deaths.
- Nav bar: a highlight slides to the tapped tab, its icon lifts, screens slide from the side you move towards, plus turns into a close button. All of it is off when the phone asks for less motion.
- The "Performance" tab is labelled "Points". The plus menu is a grid with every action it had before.
- Look only: no change to data, logic or where a button leads.

**Approaches**
1. Theme tokens, shared components, then screens (picked): one change restyles most of the app.
2. Restyle screen by screen: smaller steps, but two looks side by side for weeks.
3. A UI library: a new look for free, but it replaces components that already work.

**Order:** shared parts, nav bar and Home, then stop for the owner's check. After that the other screens and the Save bar on forms.

**Builder's calls:** `expo-blur` with `dimezisBlurViewSdk31Plus`; below Android 12 the glass is a nearly solid fill, because blurring there is slow. The plus menu is drawn above the tabs, not in a `Modal`, so it can blur the screen behind it.
