// Инлайновые SVG-иконки (без сторонних пак-ов) и логотип.
import iconUrl from "../../assets/icon.svg";

interface IconProps {
  className?: string;
  size?: number;
}

function Svg({ size = 20, className, children, viewBox = "0 0 24 24" }: IconProps & { children: React.ReactNode; viewBox?: string }) {
  return (
    <svg width={size} height={size} viewBox={viewBox} fill="none" className={className} aria-hidden>
      {children}
    </svg>
  );
}

export function StarLogo({ size = 26 }: IconProps) {
  return <img src={iconUrl} width={size} height={size} alt="OneCloud" className="rounded-lg" draggable={false} />;
}

export function PlayIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M8 5.5v13l11-6.5L8 5.5Z" fill="currentColor" />
    </Svg>
  );
}

export function PauseIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="7" y="5" width="3.6" height="14" rx="1.2" fill="currentColor" />
      <rect x="13.4" y="5" width="3.6" height="14" rx="1.2" fill="currentColor" />
    </Svg>
  );
}

export function PrevIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M7 6v12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M18 6.8v10.4L9.5 12 18 6.8Z" fill="currentColor" />
    </Svg>
  );
}

export function NextIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M17 6v12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M6 6.8v10.4L14.5 12 6 6.8Z" fill="currentColor" />
    </Svg>
  );
}

export function ShuffleIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 7h3.5c2 0 3.2 1 4.3 2.6l2.6 4C15.5 15 16.6 16 18.5 16H20M4 16h3.5c2 0 3.2-1 4.3-2.6l2.6-4C15.5 8 16.6 7 18.5 7H20"
        stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="m17.5 4.5 2.8 2.5-2.8 2.5M17.5 13.5l2.8 2.5-2.8 2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function RepeatIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M7 5h9a4 4 0 0 1 4 4v1M17 19H8a4 4 0 0 1-4-4v-1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="m17 2.5 3 2.5-3 2.5M7 16.5 4 19l3 2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function RepeatOneIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M7 5h9a4 4 0 0 1 4 4v1M17 19H8a4 4 0 0 1-4-4v-1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="m17 2.5 3 2.5-3 2.5M7 16.5 4 19l3 2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M11.8 9.5l1.4-.8V15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function HeartIcon({ filled, ...p }: IconProps & { filled?: boolean }) {
  return (
    <Svg {...p}>
      <path
        d="M12 20.3 4.9 13a4.9 4.9 0 0 1 0-6.9 4.7 4.7 0 0 1 6.8 0l.3.4.3-.4a4.7 4.7 0 0 1 6.8 0 4.9 4.9 0 0 1 0 6.9L12 20.3Z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function VolumeIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 10v4h3l4.5 3.8V6.2L7 10H4Z" fill="currentColor" />
      <path d="M15 9.5a3.4 3.4 0 0 1 0 5M17.5 7.2a6.8 6.8 0 0 1 0 9.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </Svg>
  );
}

export function MutedIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 10v4h3l4.5 3.8V6.2L7 10H4Z" fill="currentColor" />
      <path d="m15 9.8 4.4 4.4M19.4 9.8 15 14.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </Svg>
  );
}

export function LyricsIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 6h14M5 10.5h14M5 15h9M5 19.5h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="18" cy="17.6" r="2.6" stroke="currentColor" strokeWidth="1.6" />
    </Svg>
  );
}

export function ExpandIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function CollapseIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function CloseIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </Svg>
  );
}

export function MinimizeIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </Svg>
  );
}

export function MaximizeIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="5.5" y="5.5" width="13" height="13" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
    </Svg>
  );
}

export function RestoreIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="4.5" y="7.5" width="9" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 7.5V6a1.5 1.5 0 0 1 1.5-1.5H18A1.5 1.5 0 0 1 19.5 6v8.5A1.5 1.5 0 0 1 18 16h-1.5" stroke="currentColor" strokeWidth="1.8" />
    </Svg>
  );
}

export function SearchIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="m16 16 4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </Svg>
  );
}

export function LinkIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M9.5 14.5 14.5 9.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M7 12 4.8 14.2a3.6 3.6 0 0 0 5.1 5.1L12 17.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M17 12l2.2-2.2a3.6 3.6 0 0 0-5.1-5.1L12 6.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </Svg>
  );
}

export function PlusIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </Svg>
  );
}

export function HomeIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1v-8.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </Svg>
  );
}

export function LibraryIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 4v16M10 4v16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="m14 5.5 5.5 1.2-3 13.3L11 18.8 14 5.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </Svg>
  );
}

export function QueueIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 6.5h13M4 12h13M4 17.5h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="16.5" cy="17.5" r="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M18.5 17.5V8.6l2.8-.8V12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function MusicNoteIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="9" cy="17" r="3" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 17V5.5l8-2V8l-8 2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function ClockIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 7.5V12l3 2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </Svg>
  );
}

export function LogoutIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M14 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19H14M10 12h9.5M16.5 8.5 20 12l-3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function ShiftIcon({ plus, ...p }: IconProps & { plus?: boolean }) {
  return (
    <Svg {...p}>
      <path d="M4 12h13M13 8l4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d={plus ? "M20 5v4M18 7h4" : "M20 5v4M18 7h4"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0" />
      <path d={plus ? "M20 6v5M17.5 8.5H22" : "M20 6v5M17.5 8.5H22"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </Svg>
  );
}

export function EditIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m14.5 5.5 4 4L8 20H4v-4L14.5 5.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="m13 7 4 4" stroke="currentColor" strokeWidth="1.8" />
    </Svg>
  );
}

export function Spinner({ size = 22, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="rgba(255,255,255,0.15)" strokeWidth="2.4" fill="none" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="#E10613" strokeWidth="2.4" strokeLinecap="round" fill="none">
        <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.9s" repeatCount="indefinite" />
      </path>
    </svg>
  );
}

export function SettingsIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M12 3.8v2.1M12 18.1v2.1M20.2 12h-2.1M5.9 12H3.8M17.8 6.2l-1.5 1.5M7.7 16.3l-1.5 1.5M17.8 17.8l-1.5-1.5M7.7 7.7 6.2 6.2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function ChevronLeftIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m14.5 6-6 6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function ChevronRightIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m9.5 6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function DotsIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="5" cy="12" r="1.7" fill="currentColor" />
      <circle cx="12" cy="12" r="1.7" fill="currentColor" />
      <circle cx="19" cy="12" r="1.7" fill="currentColor" />
    </Svg>
  );
}

export function ExternalIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M13.5 5H19v5.5M19 5l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 14v4a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18V6.5A1.5 1.5 0 0 1 6.5 5H10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </Svg>
  );
}

export function ImportIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 5h16M4 5v6a8 8 0 0 0 16 0V5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M12 19v-8m0 0-3.2 3.2M12 11l3.2 3.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 21h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </Svg>
  );
}

export function DownloadIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 4v10m0 0 4-4m-4 4-4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </Svg>
  );
}

export function ListPlusIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 6.5h12M4 11.5h12M4 16.5h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M16.5 12.5v7M13 16h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </Svg>
  );
}

export function UndoIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 9h9.5a4.5 4.5 0 1 1 0 9H8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="m7.5 5.5-3.5 3.5 3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function CheckIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m5 12.5 4.5 4.5L19 7" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function TimerIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="13" r="7.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 9.5V13l2.5 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M10 2.5h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </Svg>
  );
}

export function RefreshIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path
        d="M20 12a8 8 0 1 1-2.34-5.66M20 3.5V7h-3.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function EyeIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
    </Svg>
  );
}

export function EyeOffIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 4l16 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M9.8 5.9A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17.6 17.6 0 0 1-3.1 3.9M6.3 7.8A17.3 17.3 0 0 0 2.5 12S6 18.5 12 18.5a9.4 9.4 0 0 0 3.5-.7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function SlidersIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 8h9M17 8h3M4 16h3M11 16h9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="15" cy="8" r="2.2" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="9" cy="16" r="2.2" stroke="currentColor" strokeWidth="1.8" />
    </Svg>
  );
}

export function LangIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3.5 6.5h8M7.5 4.5v2M9.5 6.5c-.6 3.2-3 5.8-6 6.9M5.5 8.5c1 2.2 2.9 3.8 5.2 4.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M12.5 19.5 17 8.5l4.5 11M14 16h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function FeedIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 18V9M9.5 18V5M14 18v-8M18.5 18v-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </Svg>
  );
}

export function ChartIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 20h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="6" y="11" width="3.4" height="6" rx="1" fill="currentColor" opacity="0.85" />
      <rect x="11.3" y="7" width="3.4" height="10" rx="1" fill="currentColor" opacity="0.85" />
      <rect x="16.6" y="3.5" width="3.4" height="13.5" rx="1" fill="currentColor" opacity="0.85" />
    </Svg>
  );
}

/** Настройки текста песни: строки текста + искра. */
export function LyricsToolsIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 7h9M4 12h7M4 17h9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M18 5.5l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9.9-2.2Z"
        fill="currentColor"
      />
      <path d="M17.5 14.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4Z" fill="currentColor" opacity=".7" />
    </Svg>
  );
}
