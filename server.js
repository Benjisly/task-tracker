const path = require("path");
const bcrypt = require("bcrypt");
const express = require("express");
const session = require("express-session");
const db = require("./database");

const app = express();
const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || "job-tracker-dev-secret";
const validStatuses = ["Applied", "Interview", "Offer", "Rejected"];
const validRoles = ["admin", "manager", "user"];

app.use(express.json());
app.use(
  session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: false
    }
  })
);
app.use(express.static(path.join(__dirname, "public")));

function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(row);
    });
  });
}

function dbAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(rows);
    });
  });
}

function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      if (error) {
        reject(error);
        return;
      }

      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  };
}

async function countUsers() {
  const result = await dbGet("SELECT COUNT(*) AS count FROM users");
  return result?.count || 0;
}

function requireAuth(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: "Authentication required." });
  }

  next();
}

function requireRole(roles) {
  return (req, res, next) => {
    if (!req.session.user || !roles.includes(req.session.user.role)) {
      return res.status(403).json({ error: "You do not have permission for this action." });
    }

    next();
  };
}

async function getApplicationById(id) {
  return dbGet(
    `
      SELECT
        applications.id,
        applications.user_id,
        applications.company_name,
        applications.job_title,
        applications.application_status,
        applications.date_applied,
        users.name AS owner_name,
        users.email AS owner_email
      FROM applications
      LEFT JOIN users ON users.id = applications.user_id
      WHERE applications.id = ?
    `,
    [id]
  );
}

function canManageApplication(user, application) {
  if (!application) {
    return false;
  }

  if (user.role === "admin" || user.role === "manager") {
    return true;
  }

  return application.user_id === user.id;
}

app.get("/api/session", (req, res) => {
  res.json({ user: req.session.user || null });
});

app.post("/api/auth/signup", async (req, res) => {
  try {
    const name = req.body.name?.trim();
    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password;
    const requestedRole = req.body.role;

    if (!name) {
      return res.status(400).json({ error: "Name is required." });
    }

    if (!email) {
      return res.status(400).json({ error: "Email is required." });
    }

    if (!password || password.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    const existingUser = await dbGet("SELECT id FROM users WHERE email = ?", [email]);
    if (existingUser) {
      return res.status(409).json({ error: "An account with that email already exists." });
    }

    const userCount = await countUsers();
    let role = "user";
    if (userCount === 0) {
      role = validRoles.includes(requestedRole) ? requestedRole : "admin";
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const result = await dbRun(
      "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
      [name, email, passwordHash, role]
    );

    const user = sanitizeUser({ id: result.lastID, name, email, role });
    req.session.user = user;

    res.status(201).json({ user });
  } catch (error) {
    res.status(500).json({ error: "Failed to create account." });
  }
});

app.post("/api/auth/signin", async (req, res) => {
  try {
    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password;

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const user = await dbGet(
      "SELECT id, name, email, password_hash, role FROM users WHERE email = ?",
      [email]
    );

    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    req.session.user = sanitizeUser(user);
    res.json({ user: req.session.user });
  } catch (error) {
    res.status(500).json({ error: "Failed to sign in." });
  }
});

app.post("/api/auth/logout", requireAuth, (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({ error: "Failed to log out." });
    }

    res.clearCookie("connect.sid");
    res.status(204).send();
  });
});

app.get("/api/users", requireAuth, requireRole(["admin"]), async (req, res) => {
  try {
    const users = await dbAll("SELECT id, name, email, role FROM users ORDER BY name ASC");
    res.json(users);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch users." });
  }
});

app.patch("/api/users/:id/role", requireAuth, requireRole(["admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    const role = req.body.role;

    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: "Invalid role." });
    }

    const existingUser = await dbGet("SELECT id FROM users WHERE id = ?", [id]);
    if (!existingUser) {
      return res.status(404).json({ error: "User not found." });
    }

    await dbRun("UPDATE users SET role = ? WHERE id = ?", [role, id]);

    if (req.session.user.id === Number(id)) {
      req.session.user.role = role;
    }

    const updatedUser = await dbGet("SELECT id, name, email, role FROM users WHERE id = ?", [id]);
    res.json(updatedUser);
  } catch (error) {
    res.status(500).json({ error: "Failed to update user role." });
  }
});

app.get("/api/applications", requireAuth, async (req, res) => {
  try {
    const user = req.session.user;
    const isElevated = user.role === "admin" || user.role === "manager";
    const sql = `
      SELECT
        applications.id,
        applications.user_id,
        applications.company_name,
        applications.job_title,
        applications.application_status,
        applications.date_applied,
        users.name AS owner_name,
        users.email AS owner_email
      FROM applications
      LEFT JOIN users ON users.id = applications.user_id
      ${isElevated ? "" : "WHERE applications.user_id = ?"}
      ORDER BY applications.id DESC
    `;
    const applications = await dbAll(sql, isElevated ? [] : [user.id]);
    res.json(applications);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch applications." });
  }
});

app.post("/api/applications", requireAuth, async (req, res) => {
  try {
    const companyName = req.body.companyName?.trim();
    const jobTitle = req.body.jobTitle?.trim();
    const applicationStatus = req.body.applicationStatus || "Applied";
    const dateApplied = req.body.dateApplied || null;

    if (!companyName) {
      return res.status(400).json({ error: "Company name is required." });
    }

    if (!jobTitle) {
      return res.status(400).json({ error: "Job title is required." });
    }

    if (!validStatuses.includes(applicationStatus)) {
      return res.status(400).json({ error: "Invalid application status." });
    }

    const result = await dbRun(
      `
        INSERT INTO applications (user_id, company_name, job_title, application_status, date_applied)
        VALUES (?, ?, ?, ?, ?)
      `,
      [req.session.user.id, companyName, jobTitle, applicationStatus, dateApplied]
    );

    const application = await getApplicationById(result.lastID);
    res.status(201).json(application);
  } catch (error) {
    res.status(500).json({ error: "Failed to add application." });
  }
});

app.patch("/api/applications/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const applicationStatus = req.body.applicationStatus;

    if (!validStatuses.includes(applicationStatus)) {
      return res.status(400).json({ error: "Invalid application status." });
    }

    const application = await getApplicationById(id);
    if (!application) {
      return res.status(404).json({ error: "Application not found." });
    }

    if (!canManageApplication(req.session.user, application)) {
      return res.status(403).json({ error: "You do not have permission for this application." });
    }

    await dbRun("UPDATE applications SET application_status = ? WHERE id = ?", [
      applicationStatus,
      id
    ]);

    const updatedApplication = await getApplicationById(id);
    res.json(updatedApplication);
  } catch (error) {
    res.status(500).json({ error: "Failed to update application." });
  }
});

app.delete("/api/applications/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const application = await getApplicationById(id);

    if (!application) {
      return res.status(404).json({ error: "Application not found." });
    }

    if (!canManageApplication(req.session.user, application)) {
      return res.status(403).json({ error: "You do not have permission for this application." });
    }

    await dbRun("DELETE FROM applications WHERE id = ?", [id]);
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: "Failed to delete application." });
  }
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
