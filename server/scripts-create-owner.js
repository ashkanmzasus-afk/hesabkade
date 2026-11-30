// node scripts-create-owner.js "نام شرکت" username password   (پس از npm run build؛ DATABASE_URL با نقش مدیر)
const {Pool}=require('pg'),{hashPassword}=require('./dist/core/auth');
(async()=>{const [co,u,p]=process.argv.slice(2);if(!co||!u||!p)throw new Error('استفاده: node scripts-create-owner.js "شرکت" user pass');
 const db=new Pool({connectionString:process.env.DATABASE_URL}),c=await db.query('INSERT INTO companies(name) VALUES($1) RETURNING id',[co]),
 us=await db.query('INSERT INTO users(username,password_hash) VALUES($1,$2) RETURNING id',[u,hashPassword(p)]);
 await db.query("INSERT INTO memberships(company_id,user_id,role) VALUES($1,$2,'owner')",[c.rows[0].id,us.rows[0].id]);console.log('شرکت',c.rows[0].id);await db.end()})().catch(e=>{console.error(e.message);process.exit(1)});
