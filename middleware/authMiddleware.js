const jwt = require('jsonwebtoken');
const SECRET_KEY = "kpi_secret_key_2026";

module.exports = (req, res, next) => {
  const token = req.headers['authorization']?.split(' ')[1]; 

  if (!token) {
    return res.status(401).json({ message: "Немає токена, доступ заборонено" }); 
  }

  try {
    const decoded = jwt.verify(token, SECRET_KEY); 
    req.user = decoded; 
    next(); 
  } catch (error) {
    res.status(401).json({ message: "Невірний токен" }); 
  }
};