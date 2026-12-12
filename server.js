import { app } from './src/server.js';

const port = Number(process.env.PORT || 8082);
app.listen(port, () => console.log(`Image filter listening on port ${port}`));
