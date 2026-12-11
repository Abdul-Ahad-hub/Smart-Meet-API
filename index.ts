import "dotenv/config";
import dns from "node:dns";
dns.setDefaultResultOrder("ipv4first");
import express from "express";
import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@apollo/server/express4";
import cors from "cors";
import bodyParser from "body-parser";

import organRoute from "./Src/Presentation/OrganizationRoutes/organization.js";
import userRoute from "./Src/Presentation/userRoutes/users.js";
import MemberRoute from "./Src/Presentation/MemberRoutes/Members.js";
import MeetingRoute from "./Src/Presentation/MeetingRoutes/Meeting.js";
import { resolvers } from "./Src/Infrastructure/GraphQL/resolver.js";
import { typeDefs } from "./Src/Infrastructure/GraphQL/typeDefs.js";
import { verifyUser } from "./Src/Presentation/MiddleWares/jwtAuthMiddleware.js";
import { uploadDir } from "./Src/Presentation/MiddleWares/ImageMiddleware.js";
import PostSQLClient from "./Src/Infrastructure/Database/dbCon.js";

const app = express();
const port = process.env.PORT || 4000;

let graphqlMiddlewarePromise: Promise<any> | null = null;
function getGraphQLMiddleware() {
  if (!graphqlMiddlewarePromise) {
    graphqlMiddlewarePromise = (async () => {
      const server = new ApolloServer({ typeDefs, resolvers });
      await server.start();
      return expressMiddleware(server, {
        context: async ({ req }: any) => ({ userId: req.user?.id }),
      });
    })().catch((err) => {
      graphqlMiddlewarePromise = null;
      throw err;
    });
  }
  return graphqlMiddlewarePromise;
}

app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "ngrok-skip-browser-warning"],
  })
);

app.use(bodyParser.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/", (_req, res) => {
  res.status(200).json({ status: "ok", service: "SmartMeet API" });
});

app.get("/check", (_req, res) => {
  res.status(200).json("Everything is okay");
});

app.get("/favicon.ico", (_req, res) => {
  res.status(204).end();
});

app.use("/uploads", express.static(uploadDir));

app.use("/graphql", verifyUser, async (req: any, res: any, next: any) => {
  try {
    const mw = await getGraphQLMiddleware();
    return mw(req, res, next);
  } catch (err) {
    return next(err);
  }
});

// REST routes
app.use("/api", userRoute);
app.use("/api", organRoute);
app.use("/api", MeetingRoute);
app.use("/api", MemberRoute);

// Global JSON error handler (catches Multer & unexpected errors cleanly)
app.use((err: any, _req: any, res: any, _next: any) => {
  console.error("[Unhandled Error]:", err);
  const status = err?.status || (err?.name === "MulterError" ? 400 : 500);
  const message = err?.message || "Internal Server Error";
  res.status(status).json({ message });
});

if (!process.env.VERCEL) {
  PostSQLClient.connectWithRetry()
    .then(() => {
      app.listen(port, () => {
        console.log(`Server running on http://localhost:${port}`);
      });
    })
    .catch((err) => {
      console.error("Failed to start server:", err);
      process.exit(1);
    });
}

export default app;
