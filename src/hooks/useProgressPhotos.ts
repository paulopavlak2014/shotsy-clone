import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { eq } from '@/db/schema';
import { progressPhotos } from '@/db/schema';

/** Lista leve: sem a imagem completa (dataUri), só miniatura e caminho. */
export function useProgressPhotos() {
  return useQuery({
    queryKey: ['progressPhotos'],
    queryFn: async () =>
      db
        .select({
          id: progressPhotos.id,
          takenAt: progressPhotos.takenAt,
          label: progressPhotos.label,
          thumbnail: progressPhotos.thumbnail,
          fileUri: progressPhotos.fileUri,
          createdAt: progressPhotos.createdAt,
        })
        .from(progressPhotos)
        .all(),
  });
}

/** Carrega a imagem completa de uma foto específica (fallback web). */
export function useProgressPhotoData(id: string | null) {
  return useQuery({
    queryKey: ['progressPhotos', 'data', id],
    enabled: !!id,
    queryFn: async () => {
      if (!id) return null;
      return db.select({ dataUri: progressPhotos.dataUri }).from(progressPhotos).where(eq(progressPhotos.id, id)).get() ?? null;
    },
  });
}

export function useCreateProgressPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: typeof progressPhotos.$inferInsert) => {
      db.insert(progressPhotos).values(data).run();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['progressPhotos'] }),
  });
}

export function useDeleteProgressPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      db.delete(progressPhotos).where(eq(progressPhotos.id, id)).run();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['progressPhotos'] }),
  });
}

/** Remove todas as fotos (medidas e outros dados permanecem). */
export function useDeleteAllProgressPhotos() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      db.delete(progressPhotos).run();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['progressPhotos'] }),
  });
}
