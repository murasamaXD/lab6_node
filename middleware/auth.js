const jwt = require('jsonwebtoken');
const SECRET_KEY = "kpi_secret_key_2026";

const authenticateToken = (req, res, next) => {
 
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; 

  if (!token) return res.status(401).json({ message: "Доступ заборонено (немає токена)" }); 

  try {
    const decoded = jwt.verify(token, SECRET_KEY); 
    req.user = decoded; 
    next(); 
  } catch (error) {
    return res.status(401).json({ message: "Невірний або прострочений токен" });
  }
};

module.exports = authenticateToken;