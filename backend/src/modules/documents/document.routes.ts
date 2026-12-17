import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../../config/env';
import { requirePermission } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { AppError } from '../../utils/AppError';
import { objectIdSchema } from '../../utils/objectId';
import { created, ok } from '../../utils/response';
import * as svc from './document.service';

/**
 * Mounted at /api/projects/:id/documents. Auth and organization membership are enforced by the
 * projects router; the service additionally scopes every lookup to the caller's organization.
 * Files are held in memory only long enough to validate and extract them (size-limited by multer).
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 5 },
});

function singleFile(req: Request, res: Response, next: NextFunction) {
  upload.single('file')(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') return next(new AppError(413, 'FILE_TOO_LARGE', `Files can be up to ${env.MAX_UPLOAD_MB} MB.`));
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') return next(AppError.badRequest('Upload one file at a time in the "file" field.'));
      return next(AppError.badRequest(err.message));
    }
    next(err);
  });
}

const org = (req: Request) => req.membership!.organizationId;
const pid = (req: Request) => String(req.params.id);
const docParams = z.object({ id: objectIdSchema, documentId: objectIdSchema });

const router = Router({ mergeParams: true });
router.get('/', requirePermission('project:read'), async (req, res) => ok(res, await svc.listDocuments(org(req), pid(req))));
router.post('/', requirePermission('brief:write'), singleFile, async (req, res) =>
  created(res, await svc.uploadDocument(org(req), pid(req), req.user!.id, req.file)),
);
router.get('/:documentId', requirePermission('project:read'), validate({ params: docParams }), async (req, res) =>
  ok(res, await svc.getDocument(org(req), pid(req), String(req.params.documentId))),
);
router.delete('/:documentId', requirePermission('brief:write'), validate({ params: docParams }), async (req, res) => {
  await svc.deleteDocument(org(req), pid(req), String(req.params.documentId));
  ok(res, { deleted: true });
});

export default router;
