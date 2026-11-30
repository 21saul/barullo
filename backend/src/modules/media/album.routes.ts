// Las fotos del álbum de una noche, en la administración (bajo ADMIN_PREFIX, con sesión; basta el rol editor).
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { ctxOf } from "../../lib/context.ts";
import { errorResponses } from "../../lib/http.ts";
import { mediaSchema } from "../../lib/media.ts";
import { listOf } from "../../lib/pagination.ts";
import { replaceAlbumPhotos } from "./album.data.ts";
import { albumPhotosSchema, idParams, MAX_ALBUM_PHOTOS } from "./media.schemas.ts";

export const albumAdminRoutes: FastifyPluginAsyncZod = async (app) => {
  app.put(
    "/events/:id/photos",
    {
      schema: {
        tags: ["Admin · Álbumes"],
        summary: "Sustituye las fotos del álbum de una noche",
        description:
          `\`mediaIds\` es la lista ordenada y completa de las fotos del álbum (hasta ${MAX_ALBUM_PHOTOS}): reordena, ` +
          "añade y quita en una sola operación: lo que no esté en la lista sale del álbum (la imagen no se borra). Cada identificador, una vez, de una imagen que exista y sea de tipo " +
          "`foto` (400 en `mediaIds.<n>`). Si algo no vale, el álbum queda como estaba. La portada de la noche no " +
          "cambia aunque su imagen salga del álbum. Los identificadores de las fotos actuales están en " +
          "`GET /admin/events/:id` (`photos`).",
        params: idParams,
        body: albumPhotosSchema,
        response: { 200: listOf(mediaSchema), ...errorResponses(400, 401, 404) },
      },
    },
    async (request) => {
      const items = await replaceAlbumPhotos(ctxOf(app), request.params.id, request.body.mediaIds);
      app.notifyChange("events", "albums");
      return { items };
    },
  );
};
