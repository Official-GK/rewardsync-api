# RewardSync API Server

Real-time loyalty rewards backend API with Socket.IO integration.

## Features

- 🔐 JWT Authentication
- 📱 Phone number based authentication
- 💰 Multi-brand wallet system
- 🎯 Squad missions and team goals
- 🎁 Real-time loot drops
- 📊 Leaderboards
- 🎟️ Coupon management
- ⚡ Socket.IO for real-time updates

## Tech Stack

- Node.js + Express
- MongoDB Atlas
- Socket.IO
- JWT Authentication
- Mongoose ODM

## Setup

1. Clone the repository:
```bash
git clone https://github.com/Official-GK/rewardsync-api.git
cd rewardsync-api
```

2. Install dependencies:
```bash
npm install
```

3. Create `.env` file (use `.env.example` as template):
```env
PORT=5001
MONGODB_URI=your_mongodb_atlas_connection_string
NODE_ENV=production
JWT_SECRET=your_secure_jwt_secret
FRONTEND_URL=*
```

4. Start the server:
```bash
npm start
```

For development with auto-reload:
```bash
npm run dev
```

## API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user

### Users
- `GET /api/users/:userId` - Get user wallet & profile
- `GET /api/users/:userId/coupons/:brand` - Get brand coupons

### Transactions
- `POST /api/webhook/transaction` - Process transaction (Points/Coupon)
- `GET /api/transactions/:userId` - Get user transactions

### Squads
- `POST /api/squads` - Create new squad
- `POST /api/squads/join` - Join squad with invite code
- `GET /api/squads/:squadId` - Get squad details
- `PUT /api/squads/:squadId/name` - Update squad name
- `POST /api/squads/:squadId/mission` - Select squad mission

### Leaderboard
- `GET /api/leaderboard?brand=all` - Get leaderboard (global or brand-specific)

## Brand Loyalty Programs

| Brand | Calculation | Max Limit |
|-------|------------|-----------|
| Starbucks | ₹50 = 1 Star | 20 Stars |
| Flipkart | ₹100 = 4 SuperCoins | 50 SuperCoins |
| McDonald's | ₹1 = 1 McPoint | 100 McPoints |
| Burger King | ₹10 = 1 Crown | 50 Crowns |
| Nykaa | ₹100 = 1 Point | 10 Points |
| Amazon Pay | 5% Cashback | ₹100 |

## Socket.IO Events

### Client → Server
- `connection` - Client connects

### Server → Client
- `wallet_update` - Wallet balance updated
- `loot_drop` - Loot chest triggered
- `squad_update` - Squad progress updated
- `squad_mission_update` - Mission status changed
- `leaderboard_update` - Rankings changed

## Deployment

### Render / Railway / Heroku
1. Set environment variables in platform dashboard
2. Connect GitHub repository
3. Deploy from main branch

### Environment Variables Required
- `MONGODB_URI` - MongoDB Atlas connection string
- `JWT_SECRET` - Secret key for JWT tokens
- `NODE_ENV` - Set to "production"
- `FRONTEND_URL` - Your frontend URL (or * for all)
- `PORT` - Port number (auto-assigned on most platforms)

## License

MIT

## Author

Gaurav Kulkarni - [@Official-GK](https://github.com/Official-GK)
