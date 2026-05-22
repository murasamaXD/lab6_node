const { Sequelize } = require('sequelize');

const sequelize = new Sequelize('web_backend_lab', 'root', 'zlt,bk6002', {
  host: 'localhost',
  dialect: 'mysql'
});

module.exports = sequelize;