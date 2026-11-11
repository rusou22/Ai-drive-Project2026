export interface AiHistoryItem {
  id: number;
  prompt: string;
  response: string;
  createdAt: string;
}

export interface AiDiagnostic {
  requestId: string;
  stage: 'request' | 'read';
  code: string;
}

export interface AiDependencies {
  listHistory: () => Promise<AiHistoryItem[]>;
  isDemoEnabled?: () => boolean;
  log?: (entry: AiDiagnostic) => void;
}
