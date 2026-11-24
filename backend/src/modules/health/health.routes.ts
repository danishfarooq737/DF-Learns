import { Router } from 'express';
import { getHealth, getReadiness } from './health.controller';

export const healthRoutes = Router();

healthRoutes.get('/health', getHealth);
healthRoutes.get('/health/ready', getReadiness);
