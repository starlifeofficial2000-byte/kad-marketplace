import {
    NavLink,
    useNavigate
} from "react-router-dom";

import {
    useState,
    useEffect
} from "react";

import {
    FaChartPie,
    FaUsers,
    FaBoxOpen,
    FaStore,
    FaCrown,
    FaBullhorn,
    FaLifeRing,
    FaCog,
    FaHome,
    FaEnvelope,
    FaShieldAlt,
    FaSignOutAlt,
    FaBars,
    FaTimes,
    FaUserShield,
    FaKey,
    FaMobileAlt,
    FaClipboardList,
    FaHistory,
    FaFlag,
    FaStar,
    FaSitemap,
    FaIdCard,
    FaGift,
    FaBan
} from "react-icons/fa";

import "./Sidebar.css";


function Sidebar() {

    const navigate = useNavigate();


    /* =====================================================
       RESPONSIVE STATE

       Desktop:
       > 1100px = sidebar open

       Tablet:
       769px - 1100px = sidebar hidden

       Mobile:
       <= 768px = sidebar hidden
    ===================================================== */

    const getIsCompactScreen = () => {
        return window.innerWidth <= 1100;
    };


    const [isCompactScreen, setIsCompactScreen] =
        useState(getIsCompactScreen());


    const [isOpen, setIsOpen] =
        useState(!getIsCompactScreen());


    /* =====================================================
       USER
    ===================================================== */

    const user = JSON.parse(
        localStorage.getItem("user") || "{}"
    );


    const permissions =
        user.permissions || [];


    /* =====================================================
       PERMISSIONS
    ===================================================== */

    const hasPermission = (...required) => {

        if (
            user.roles?.includes("Super Admin") ||
            user.role === "super_admin" ||
            user.role === "Super Admin"
        ) {
            return true;
        }


        return required.every(
            permission =>
                permissions.includes(permission)
        );

    };


    /* =====================================================
       RESPONSIVE SCREEN CHECK
    ===================================================== */

    useEffect(() => {

        const handleResize = () => {

            const compact =
                window.innerWidth <= 1100;


            setIsCompactScreen(compact);


            /*
             * Desktop automatically keeps
             * the sidebar visible.
             */
            if (!compact) {

                setIsOpen(true);

            } else {

                /*
                 * Tablet/mobile starts closed.
                 */
                setIsOpen(false);

            }

        };


        window.addEventListener(
            "resize",
            handleResize
        );


        return () => {

            window.removeEventListener(
                "resize",
                handleResize
            );

        };

    }, []);


    /* =====================================================
       BODY SCROLL LOCK
    ===================================================== */

    useEffect(() => {

        if (
            isCompactScreen &&
            isOpen
        ) {

            document.body.style.overflow =
                "hidden";

        } else {

            document.body.style.overflow =
                "";

        }


        return () => {

            document.body.style.overflow =
                "";

        };

    }, [
        isCompactScreen,
        isOpen
    ]);


    /* =====================================================
       CLOSE MENU
    ===================================================== */

    const closeMenu = () => {

        if (isCompactScreen) {

            setIsOpen(false);

        }

    };


    /* =====================================================
       TOGGLE MENU
    ===================================================== */

    const toggleSidebar = () => {

        setIsOpen(
            previous => !previous
        );

    };


    /* =====================================================
       MENU
    ===================================================== */

    const menus = [

        {
            title: "Dashboard",
            icon: <FaChartPie />,
            link: "/admin/dashboard",
            show: true
        },

        {
            title: "Users",
            icon: <FaUsers />,
            link: "/admin/users",
            show: hasPermission("manage_users")
        },

        {
            title: "Roles",
            icon: <FaUserShield />,
            link: "/admin/roles",
            show: hasPermission("manage_roles")
        },

        {
            title: "Permissions",
            icon: <FaKey />,
            link: "/admin/permissions",
            show: hasPermission("manage_permissions")
        },

        {
            title: "Products",
            icon: <FaBoxOpen />,
            link: "/admin/products",
            show: hasPermission("manage_products")
        },

        {
            title: "Stores",
            icon: <FaStore />,
            link: "/admin/stores",
            show: hasPermission("manage_stores")
        },

        {
            title: "Verifications",
            icon: <FaIdCard />,
            link: "/admin/verifications",
            show: hasPermission("manage_stores")
        },

        {
            title: "Categories",
            icon: <FaSitemap />,
            link: "/admin/categories",
            show: hasPermission("manage_categories")
        },

        {
            title: "Reports",
            icon: <FaFlag />,
            link: "/admin/reports",
            show: hasPermission("manage_reports")
        },

        {
            title: "Reviews",
            icon: <FaStar />,
            link: "/admin/reviews",
            show: hasPermission("manage_reviews")
        },

        {
            title: "Subscriptions",
            icon: <FaCrown />,
            link: "/admin/subscriptions",
            show: hasPermission("manage_subscriptions")
        },

        {
            title: "Plans & Prices",
            icon: <FaGift />,
            link: "/admin/plans-prices",
            show: hasPermission("manage_subscriptions")
        },

        {
            title: "Homepage",
            icon: <FaHome />,
            link: "/admin/homepage",
            show: hasPermission("manage_homepage")
        },

        {
            title: "Advertisements",
            icon: <FaBullhorn />,
            link: "/admin/advertisements",
            show: hasPermission("manage_advertisements")
        },

        {
            title: "Messages",
            icon: <FaEnvelope />,
            link: "/admin/contact-messages",
            show: hasPermission("manage_messages")
        },

        {
            title: "Audit Logs",
            icon: <FaClipboardList />,
            link: "/admin/audit-logs",
            show: hasPermission("view_audit_logs")
        },

        {
            title: "Login History",
            icon: <FaHistory />,
            link: "/admin/login-history",
            show: hasPermission("view_login_history")
        },

        {
            title: "Security",
            icon: <FaShieldAlt />,
            link: "/admin/security",
            show: hasPermission("manage_security")
        },

        {
            title: "Blocked IPs",
            icon: <FaBan />,
            link: "/admin/blocked-ips",
            show: hasPermission("manage_security")
        },

        {
            title: "Access Codes",
            icon: <FaKey />,
            link: "/admin/access-codes",
            /* main super admin only (set by the access code gate) */
            show: sessionStorage.getItem("kad_admin_owner") === "1"
        },

        {
            title: "Authenticator App",
            icon: <FaMobileAlt />,
            link: "/admin/authenticator",
            show: true
        },

        {
            title: "Support",
            icon: <FaLifeRing />,
            link: "/admin/support",
            show: true
        },

        {
            title: "Settings",
            icon: <FaCog />,
            link: "/admin/settings",
            show: hasPermission("manage_settings")
        }

    ];


    /* =====================================================
       LOGOUT
    ===================================================== */

    const handleLogout = () => {

        localStorage.removeItem("token");
        sessionStorage.removeItem("kad_admin_code");
        localStorage.removeItem("user");

        navigate("/login");

    };


    /* =====================================================
       RENDER
    ===================================================== */

    return (

        <>

            {/* =================================================
                MENU BUTTON

                Visible on tablet + mobile only
            ================================================= */}

            {isCompactScreen && !isOpen && (

                <button
                    type="button"
                    className="menu-btn"
                    onClick={toggleSidebar}
                    aria-label="Open admin menu"
                    aria-expanded="false"
                >

                    <FaBars />

                </button>

            )}


            {/* =================================================
                BACKDROP
            ================================================= */}

            {isCompactScreen && isOpen && (

                <div
                    className="sidebar-overlay"
                    onClick={closeMenu}
                    aria-hidden="true"
                />

            )}


            {/* =================================================
                SIDEBAR
            ================================================= */}

            <aside
                className={`sidebar ${
                    isOpen
                        ? "open"
                        : "hidden"
                }`}
            >

                {/* =================================================
                    HEADER
                ================================================= */}

                <div className="sidebar-top">

                    <div className="sidebar-logo">

                        KAD ADMIN

                    </div>


                    {isCompactScreen && (

                        <button
                            type="button"
                            className="sidebar-close-button"
                            onClick={closeMenu}
                            aria-label="Close admin menu"
                        >

                            <FaTimes />

                        </button>

                    )}

                </div>


                {/* =================================================
                    MENU
                ================================================= */}

                <nav className="sidebar-menu">

                    {menus
                        .filter(
                            menu => menu.show
                        )
                        .map(menu => (

                            <NavLink
                                key={menu.link}
                                to={menu.link}
                                onClick={closeMenu}
                                className={({ isActive }) =>
                                    isActive
                                        ? "sidebar-link active"
                                        : "sidebar-link"
                                }
                            >

                                <span className="sidebar-link-icon">

                                    {menu.icon}

                                </span>


                                <span className="sidebar-link-text">

                                    {menu.title}

                                </span>

                            </NavLink>

                        ))}

                </nav>


                {/* =================================================
                    FOOTER
                ================================================= */}

                <div className="sidebar-footer">

                    <button
                        type="button"
                        className="logout-btn"
                        onClick={handleLogout}
                    >

                        <span className="sidebar-link-icon">

                            <FaSignOutAlt />

                        </span>

                        <span>

                            Logout

                        </span>

                    </button>

                </div>

            </aside>

        </>

    );

}


export default Sidebar;