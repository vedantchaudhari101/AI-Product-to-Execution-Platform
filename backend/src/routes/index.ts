import { Router } from 'express';
import mongoose from 'mongoose';
import authRoutes from '../modules/auth/auth.routes';
import userRoutes from '../modules/users/users.routes';
import organizationRoutes from '../modules/organizations/organization.routes';
import projectRoutes from '../modules/projects/project.routes';
import aiRoutes from '../modules/ai/ai.routes';

const router = Router();

router.get('/health', (_req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({ success: dbUp, data: { status: dbUp ? 'ok' : 'degraded', database: dbUp ? 'up' : 'down' } });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/organizations', organizationRoutes);
router.use('/projects', projectRoutes);
router.use('/ai', aiRoutes);

export default router;
