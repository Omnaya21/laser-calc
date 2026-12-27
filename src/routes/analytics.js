const express = require('express');
const pool = require('../db/pool');
const { requireApiAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireApiAuth);

// GET /api/analytics/dashboard
router.get('/dashboard', async (req, res, next) => {
  try {
    const [kpiRes, monthlyRes, materialRes, statusRes, lowStockRes] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS total_quotes,
                COALESCE(SUM(total), 0)::numeric AS total_revenue,
                COALESCE(SUM(profit), 0)::numeric AS total_profit,
                COALESCE(AVG(margin_percent), 0)::numeric AS avg_margin,
                COALESCE(SUM(total_hours), 0)::numeric AS total_machine_hours,
                COALESCE(SUM(CASE WHEN status IN ('approved','in_production','completed') THEN total ELSE 0 END), 0)::numeric AS won_revenue
         FROM quotes
         WHERE workshop_id = $1`,
        [req.workshopId]
      ),
      pool.query(
        `SELECT TO_CHAR(DATE_TRUNC('month', created_at), 'YYYY-MM') AS month_key,
                TO_CHAR(DATE_TRUNC('month', created_at), 'Mon YY') AS label,
                COALESCE(SUM(total), 0)::numeric AS revenue,
                COALESCE(SUM(profit), 0)::numeric AS profit,
                COUNT(*)::int AS count
         FROM quotes
         WHERE workshop_id = $1
           AND created_at >= NOW() - INTERVAL '6 months'
         GROUP BY DATE_TRUNC('month', created_at)
         ORDER BY DATE_TRUNC('month', created_at) ASC`,
        [req.workshopId]
      ),
      pool.query(
        `SELECT material_name,
                COUNT(*)::int AS quote_count,
                COALESCE(SUM(total), 0)::numeric AS revenue,
                COALESCE(SUM(profit), 0)::numeric AS profit
         FROM quotes
         WHERE workshop_id = $1
         GROUP BY material_name
         ORDER BY profit DESC
         LIMIT 6`,
        [req.workshopId]
      ),
      pool.query(
        `SELECT status, COUNT(*)::int AS count, COALESCE(SUM(total), 0)::numeric AS total
         FROM quotes
         WHERE workshop_id = $1
         GROUP BY status`,
        [req.workshopId]
      ),
      pool.query(
        `SELECT id, name, stock_sheets, low_stock_threshold
         FROM materials
         WHERE workshop_id = $1 AND stock_sheets <= low_stock_threshold
         ORDER BY stock_sheets ASC`,
        [req.workshopId]
      ),
    ]);

    const kpi = kpiRes.rows[0];
    return res.json({
      kpis: {
        total_quotes: kpi.total_quotes,
        total_revenue: Number(kpi.total_revenue),
        won_revenue: Number(kpi.won_revenue),
        total_profit: Number(kpi.total_profit),
        avg_margin: Number(kpi.avg_margin),
        total_machine_hours: Number(kpi.total_machine_hours),
      },
      monthly: monthlyRes.rows.map((r) => ({
        month_key: r.month_key,
        label: r.label,
        revenue: Number(r.revenue),
        profit: Number(r.profit),
        count: r.count,
      })),
      top_materials: materialRes.rows.map((r) => ({
        material_name: r.material_name,
        quote_count: r.quote_count,
        revenue: Number(r.revenue),
        profit: Number(r.profit),
      })),
      by_status: statusRes.rows.map((r) => ({
        status: r.status,
        count: r.count,
        total: Number(r.total),
      })),
      low_stock: lowStockRes.rows.map((r) => ({
        id: r.id,
        name: r.name,
        stock_sheets: Number(r.stock_sheets),
        low_stock_threshold: Number(r.low_stock_threshold),
      })),
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
