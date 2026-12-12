import { Router } from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { getProducts } from '../repositories/catalogRepo.ts';
import { getAllOrders } from '../repositories/orderRepo.ts';
import { AuthedRequest } from '../security.ts';
import { formatPkr } from '../../lib/commerce.ts';

export function createAiRouter(): Router {
  const router = Router();

  router.post('/analyze', async (req: AuthedRequest, res) => {
    const mode = req.body?.mode === 'ops_advisor' ? 'ops_advisor' : 'rashan_planner';
    const query = String(req.body?.query || '').trim();
    if (!query) {
      return res.status(400).json({ error: 'Please enter a query to analyze.' });
    }
    if (mode === 'ops_advisor' && (!req.session || req.session.role === 'customer')) {
      return res.status(403).json({ error: 'Admin sign-in required for Operations Advisor.' });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in environment variables.',
      });
    }

    try {
      const products = await getProducts(false);
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const catalogContext = products
        .filter((p) => p.isActive)
        .map(
          (p) =>
            `${p.name} (${p.sku}): ${formatPkr(p.discountPricePaisa ?? p.sellingPricePaisa)} per ${p.unit}, stock ${p.availableStock}${p.expiryDate ? `, exp ${p.expiryDate}` : ''}`
        )
        .join('\n');

      const systemInstruction =
        mode === 'ops_advisor'
          ? `You are the SM MART Operations & Inventory Strategist for Haroonabad, Pakistan. Analyze inventory, FEFO expiry risks, low-stock items, and Haroonabad order fulfillment accurately using Pakistani Rupees (Rs.). Never disclose private bank account credentials.`
          : `You are the SM MART Pakistani Household Rashan & Store Planner for Haroonabad. Use ONLY the live SM MART catalog provided below with exact Pakistani Rupee (Rs.) prices and practical quantities. Keep answers concise, structured with clear bullet points, and remind users that actual weights for loose rashan items are confirmed at packing.`;

      let analyticsContext = '';
      if (mode === 'ops_advisor') {
        const orders = await getAllOrders();
        const lowStock = products
          .filter((p) => p.availableStock <= p.lowStockThreshold)
          .map((p) => p.name)
          .join(', ');
        analyticsContext = `\nCurrent Analytics:\nOrders: ${orders.length}, Low Stock: ${lowStock || 'None'}\n`;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-carbon',
        contents: `Live SM MART Catalog:\n${catalogContext}${analyticsContext}\n\nUser Query: ${query}`,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.HIGH,
          },
        },
      });

      res.json({
        answer: response.text || 'No recommendation returned.',
        model: 'gemini-4-carbon',
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const isPaidKeyIssue =
        message.includes('429') ||
        message.includes('RESOURCE_EXHAUSTED') ||
        message.includes('403') ||
        message.includes('PERMISSION_DENIED');
      res.status(isPaidKeyIssue ? 402 : 500).json({
        error: isPaidKeyIssue
          ? 'High-thinking queries with Gemini 4 Carbon require a billing-enabled API key.'
          : `Analysis failed: ${message}`,
      });
    }
  });

  return router;
}
