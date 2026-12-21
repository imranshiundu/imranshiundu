<a href="https://www.imranisdev.top/"><img src="./art/takeoff.svg" width="100%" alt="Imran Shiundu, full-stack engineer. The pilot and Pixel fly over Nairobi." /></a>

<p align="center">
  <a href="https://www.imranisdev.top/#work"><img width="31%" src="./art/work.svg" alt="Portfolio" /></a>
  <a href="https://www.imranisdev.top/cv"><img width="31%" src="./art/cv.svg" alt="Read my CV" /></a>
  <a href="https://www.imranisdev.top/card"><img width="31%" src="./art/hello.svg" alt="Contact card" /></a>
</p>

I’m **Imran**, founder and lead engineer at [TapTap Africa](https://www.imranisdev.top/projects/taptap). I build the software behind wristband payments at events and schools, from the first M-Pesa top-up to the last vendor payout.

I started with HTML games and YouTube tutorials in 2019. [Play Bug Hop, a nod to those early games ↗](https://www.imranisdev.top/?year=2019#grind)

### Can you spot the bug?

<img src="./art/glitch.svg" align="right" width="19%" alt="Glitch, the little pink bug" />

A customer starts with **KSh 0**. They top up **KSh 500** once. My server gets two M-Pesa confirmations with the same transaction ID.

**What should the balance be?** Pick an answer.

<details>
<summary><b>KSh 1,000</b></summary>

Glitch got you. That counts the messages. The customer only paid once. What would happen if the provider retried ten times?

</details>

<details>
<summary><b>KSh 500</b></summary>

You caught Glitch! I’d record the transaction ID and the credit together, with a uniqueness constraint on the provider and transaction ID. Then I’d test two confirmations arriving at exactly the same time.

[Follow a wristband payment through TapTap →](https://www.imranisdev.top/projects/taptap)

</details>

### From checkout to delivery

- **[Inside Nairobi Tours](https://insidenairobitours.com)** · I co-founded the business and built its booking platform. We took over **$10,000** in safari bookings in year one with zero chargebacks.
- **[Rush Burgers](https://rushburgers.co.ke)** · I connected online orders to a kitchen dashboard, a live order tracker and a rider app for a burger shop in Kilimani.

<details>
<summary><b>Open my toolbox</b></summary>

I build interfaces with TypeScript, React and Next.js. For payment APIs I work with Node.js, PostgreSQL and M-Pesa Daraja. The physical side includes NFC wristbands, QR readers and ESP32 boards.

I give coding agents small tasks, then review the diff and test the failure cases myself. That duplicate top-up is the sort of bug I look for.

[See the tools in context](https://www.imranisdev.top/#belt) · [What I’m working on](https://www.imranisdev.top/now)

</details>

### My 2026 skyline

<a href="https://www.imranisdev.top/stats"><img src="./profile-3d-contrib/wrapped-2026.svg" width="100%" alt="My 2026 GitHub contributions by month, active days and longest streak. Open my interactive skyline." /></a>

[Explore the last 365 days](https://www.imranisdev.top/stats) · [Browse my activity since 2019](https://www.imranisdev.top/?year=2019#grind)

<details>
<summary><b>See my language mix and recent public commits</b></summary>

<img src="./profile-3d-contrib/language-pulse.svg" width="100%" alt="Language mix across my public repositories" />

[Read the activity log](./docs/GITHUB_ACTIVITY.md)

</details>

[hello@imranisdev.top](mailto:hello@imranisdev.top) · [LinkedIn](https://www.linkedin.com/in/imranshiundu) · [Book a call](https://calendly.com/imranshiundu/30min)
