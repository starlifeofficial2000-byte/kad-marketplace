const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const User = sequelize.define(
    "User",
    {

        /* ==========================================
           PRIMARY KEY
        ========================================== */

        id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true
        },


        /* ==========================================
           BASIC USER INFORMATION
        ========================================== */

        name: {
            type: DataTypes.STRING,
            allowNull: false,
            validate: {
                notEmpty: true
            }
        },

        email: {
            type: DataTypes.STRING,
            allowNull: false,
            unique: true,
            validate: {
                isEmail: true
            }
        },

        phone: {
            type: DataTypes.STRING,
            allowNull: true
        },

        ghanaCard: {
            type: DataTypes.STRING,
            allowNull: true,
            unique: true
        },

        region: {
            type: DataTypes.STRING,
            allowNull: true
        },

        city: {
            type: DataTypes.STRING,
            allowNull: true
        },

        address: {
            type: DataTypes.STRING,
            allowNull: true
        },

        profileImage: {
            type: DataTypes.STRING,
            allowNull: false,
            defaultValue: "default.png"
        },


        /* ==========================================
           AUTHENTICATION
        ========================================== */

        password: {
            type: DataTypes.STRING,
            allowNull: false
        },

        role: {
            type: DataTypes.ENUM("user", "admin"),
            allowNull: false,
            defaultValue: "user"
        },

        status: {
            type: DataTypes.ENUM("active", "blocked"),
            allowNull: false,
            defaultValue: "active"
        },


        /* ==========================================
           ACCOUNT VERIFICATION
        ========================================== */

        emailVerified: {
            type: DataTypes.BOOLEAN,
            defaultValue: false
        },

        phoneVerified: {
            type: DataTypes.BOOLEAN,
            defaultValue: false
        },


        /* ==========================================
           LOGIN SECURITY / ACCOUNT LOCK
        ========================================== */

        loginAttempts: {
            type: DataTypes.INTEGER,
            defaultValue: 0
        },

        lockUntil: {
            type: DataTypes.DATE,
            allowNull: true
        },


        /* ==========================================
           LOGIN OTP
        ========================================== */

        loginOTP: {
            type: DataTypes.STRING,
            allowNull: true
        },

        loginOTPExpires: {
            type: DataTypes.DATE,
            allowNull: true
        },


        /* ==========================================
           TWO-FACTOR AUTHENTICATION
        ========================================== */

        twoFactorEnabled: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },

        twoFactorCode: {
            type: DataTypes.STRING,
            allowNull: true
        },

        twoFactorExpires: {
            type: DataTypes.DATE,
            allowNull: true
        },


        /* ==========================================
           PASSWORD RESET
        ========================================== */

        resetOTP: {
            type: DataTypes.STRING,
            allowNull: true
        },

        resetOTPExpires: {
            type: DataTypes.DATE,
            allowNull: true
        },

        resetVerified: {
            type: DataTypes.BOOLEAN,
            defaultValue: false
        },


        /* ==========================================
           NOTIFICATION SETTINGS
        ========================================== */

        emailNotifications: {
            type: DataTypes.BOOLEAN,
            defaultValue: true
        },

        smsNotifications: {
            type: DataTypes.BOOLEAN,
            defaultValue: false
        },

        pushNotifications: {
            type: DataTypes.BOOLEAN,
            defaultValue: true
        },


        /* ==========================================
           PRIVACY SETTINGS
        ========================================== */

        showPhone: {
            type: DataTypes.BOOLEAN,
            defaultValue: true
        },

        showOnline: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true
        },


        /* ==========================================
           ONLINE STATUS / LAST SEEN
        ========================================== */

        lastSeen: {
            type: DataTypes.DATE,
            allowNull: true,
            defaultValue: null
        },


        /* ==========================================
           FREE PLAN USAGE
        ========================================== */

        /* ==========================================
           ACCOUNT SECURITY
        ========================================== */

        emailVerifyToken: {
            type: DataTypes.STRING(128),
            allowNull: true
        },

        emailVerifyExpires: {
            type: DataTypes.DATE,
            allowNull: true
        },

        registrationIp: {
            type: DataTypes.STRING(64),
            allowNull: true
        },

        /* last 9 digits of the phone number, to find the same number written differently */
        phoneKey: {
            type: DataTypes.STRING(20),
            allowNull: true
        },

        /* raised to sign the user out everywhere */
        tokenVersion: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0
        },

        otpAttempts: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0
        },

        /* hashed admin panel access code */
        adminAccessCode: {
            type: DataTypes.STRING(100),
            allowNull: true
        },

        /* authenticator app sign-in (encrypted secret, last used 30 s step) */
        totpSecret: {
            type: DataTypes.STRING(255),
            allowNull: true
        },
        totpEnabled: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        totpLastStep: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0
        },

        freeUploadsUsed: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0
        }

    },

    /* ==========================================
       MODEL OPTIONS
    ========================================== */

    {
        tableName: "Users",
        timestamps: true
    }

);

/* the authenticator secret never leaves the server in an API answer */
const baseToJSON = User.prototype.toJSON;
User.prototype.toJSON = function toJSON() {
    const data = baseToJSON.call(this);
    delete data.totpSecret;
    delete data.totpLastStep;
    return data;
};

module.exports = User;