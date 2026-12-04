# Shermay Focus

Shermay Focus is a macOS study planner and focus timer that pairs white noise and Study With Me videos with your tasks and countdown. It’s for people who find it easier to concentrate with a little sound or visual company. Pair rain sounds with a quiet library video, use café ambience on its own, or keep everything silent. You choose how much stimulation works for you.

## Plan your study session

Write down what you want to do in any order: “Practise PTE speaking, review SQL joins, and finish my English homework. Homework comes first.” Select your energy level and click **Plan my day**. The AI suggests a task order, a duration for each task, and breaks. You can edit the plan before starting.

![An example study plan with SQL practice, a stretch break, and English review](docs/screenshots/study-plan.png)

## Set up your focus environment

- **Sound:** Choose a built-in background sound and adjust its volume. Connect Freesound to find more white noise and ambient recordings.
- **Video:** Connect your own YouTube playlist to see its videos and thumbnails in Study With Me. Pick a familiar study companion or use shuffle when you don’t want to choose.
- **Timer:** Select a task and press play. Its planned duration becomes the countdown. Follow it in the main window or use the floating timer while you work in another app.

![A 25-minute SQL session ready to start, with background sounds and Study With Me controls beside the timer](docs/screenshots/focus-session.png)

After a session, **History** shows your recorded focus time. You can review activity by day or export a weekly or monthly report as HTML or PDF.

## Getting started

Open **Shermay Focus.app** and go to **Settings**. Add an Anthropic API key for AI planning. To use external media, add a Freesound API key for sound search or a YouTube Data API key and playlist link for Study With Me. Both media integrations are optional.

Your plans, preferences, and session history are stored locally. When you request an AI plan, your task list and planning instructions are sent to Anthropic.

## Run from source

Built with Electron, HTML, CSS, and JavaScript. From the project folder on macOS:

```sh
npm ci
npm start
```

Run `npm run build:dir` to build the `.app` in `dist/`.
