# Sarvathra UI direction

Sarvathra is a personal space for thoughts and useful next steps. The interface should stay calm during a conversation and make suggestions easy to review afterward.

## Visual language

Warm paper backgrounds, deep green text, pale sage panels, and muted rust actions. System serif headlines create a relaxed tone; system sans-serif body text keeps transcripts readable. Monospaced labels distinguish timestamps and small status messages. SF Symbols and a generated waveform keep the app free of external visual assets.

The initial prototype uses a light appearance. Body text follows Dynamic Type; fixed-size display headlines and compact controls still need accessibility-size review on devices.

## Layout references

Mobbin was used to study layout patterns, not as a source of branding, assets, or copied screens:

- [Fabric recording screen](https://mobbin.com/screens/325b348f-5710-41f7-a879-dd9e18c494b3): transcript hierarchy and persistent session controls.
- [ElevenLabs recording screen](https://mobbin.com/screens/8cae62f8-a59e-4423-901a-8d3e49fa32de): a restrained waveform and a clear primary action.
- [[untitled] library](https://mobbin.com/screens/c01446b2-41fc-4a97-a621-3dca2912cabe): searchable audio rows and compact filter chips.

## Information architecture

**Conversations** is the home: start a session or revisit a thought. A conversation opens into an overview and transcript. A live session has persistent highlight, pause, and finish controls.

**Agents** holds preferences and saved drafts. During a session, a suggestion is a reviewable card. Saving a draft does not execute an external action.

**Connect** explains the intended Note Pro → phone → Mac path. Discovery and BLE service inspection are now real. Recorder authentication and Mac processing remain unavailable and are labeled separately from a Bluetooth link.

## Integration boundary

Replace synthetic events in `LiveSessionView` with a session model driven by the phone/Mac transport. Keep partial and final transcript events distinct, retain speaker and timestamp identifiers, and reconcile revisions before agents act. Device recording, phone transfer, Mac transcription, and agent execution need separate status and failure states; a connected phone alone must never imply that transcription is running.

Validate the Note Pro transport before promising live capture. Keep processing local to the Mac, and leave any optional external relay as an explicit future transport choice.

See [Meeting Transcriber reference](MEETING-TRANSCRIBER-REFERENCE.md) for the inspected local transcription architecture, proposed Mac/Rust boundaries, and resulting UI states.
