export type AudiobookDto = {
  id: string;
  title: string;
  description: string;
  fileName: string;
  fileType: string;
  fileSize: number;
};

export type AudiobookDownloadDto = {
  downloadUrl: string;
  expiresAt: string;
};
