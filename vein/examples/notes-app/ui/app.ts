import { invoke, listen, Channel, getCurrentWindow } from '@vein-apps/api';

interface NoteEntry {
  path: string;
  title: string;
  bytes: number;
  updated_at: string;
}

interface ExportProgress {
  percent: number;
  processed_files: number;
  total_files: number;
  stage: string;
}

export async function bootstrapNotesUi() {
  const notes = await invoke<NoteEntry[]>('list_notes');
  console.log('초기 로드된 노트:', notes.length);

  await listen<NoteEntry>('note:saved', (event) => {
    console.log('노트 저장 브로드캐스트 수신:', event.payload.path);
  });

  const channel = new Channel<ExportProgress>((msg) => {
    console.log(`내보내기 진행률 ${msg.percent}% (${msg.stage})`);
  });
  await invoke<number>('stream_export_notes', { on_progress: channel });

  await getCurrentWindow('main').setTitle(`Vein Notes (${notes.length}개 문서)`);
}
