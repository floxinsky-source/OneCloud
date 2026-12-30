import { CustomLyricsModal } from "./CustomLyricsModal";
import { LrcEditorModal } from "./LrcEditorModal";
import { LyricsPickerModal } from "./LyricsPickerModal";
import { TapSyncModal } from "./TapSyncModal";

export default function LyricsDialogs() {
  return <>
    <CustomLyricsModal />
    <LyricsPickerModal />
    <TapSyncModal />
    <LrcEditorModal />
  </>;
}
