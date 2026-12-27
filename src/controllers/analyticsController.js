const AnalyticsModel = require('../models/analyticsModel');

const AnalyticsController = {
  async dashboard(req, res, next) {
    try {
      const data = await AnalyticsModel.getDashboardData(req.workshopId);
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = AnalyticsController;
