import { API_BASE } from '../app.config';

export function thumbnailUrl(pieceId: string, fileId: string): string {
  return `${API_BASE}/pieces/${pieceId}/files/${fileId}/thumbnail`;
}

export function fileUrl(pieceId: string, fileId: string): string {
  return `${API_BASE}/pieces/${pieceId}/files/${fileId}`;
}
