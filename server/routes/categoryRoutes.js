const express=require("express");

const router=express.Router();

const upload=require("../middleware/upload");
const auth=require("../middleware/auth");
const admin=require("../middleware/admin");

router.use(auth,admin);

const controller=require("../controllers/categoryController");

router.get("/",controller.getAdminCategories);

router.post(

"/",

upload.fields([

{name:"icon",maxCount:1},

{name:"image",maxCount:1},

{name:"banner",maxCount:1}

]),

controller.createCategory

);

router.put(

"/:id",

upload.fields([

{name:"icon",maxCount:1},

{name:"image",maxCount:1},

{name:"banner",maxCount:1}

]),

controller.updateCategory

);

router.delete("/:id",controller.deleteCategory);

module.exports=router;