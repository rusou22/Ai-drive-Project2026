export interface AiHistoryItem {
  id: number;
  prompt: string;
  response: string;
  createdAt: string;
}

export interface AiDiagnostic {
  requestId: string;
  stage: 'request' | 'read' | 'ai' | 'save';
  code: string;
}

export interface AiDependencies {
  listHistory: () => Promise<AiHistoryItem[]>;
  generateAnswer?: (prompt: string) => Promise<string>;
  saveHistory?: (prompt: string, response: string) => Promise<AiHistoryItem>;
  isDemoEnabled?: () => boolean;
  log?: (entry: AiDiagnostic) => void;
}
