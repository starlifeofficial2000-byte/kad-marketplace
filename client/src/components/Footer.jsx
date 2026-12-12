import {
    FaFacebook,
    FaInstagram,
    FaLinkedin,
    FaTiktok,
    FaYoutube,
    FaCcVisa,
    FaCcMastercard,
    FaWhatsapp
} from "react-icons/fa";

import { FaXTwitter } from "react-icons/fa6";

import { useEffect, useState } from "react";

import { Link } from "react-router-dom";

import api from "../config/axios";

import "./Footer.css";


/* Links from Admin > Settings > General. When a link is
   not set there, the original link is used. */
const DEFAULT_LINKS = {
    facebook: "https://www.facebook.com/share/1DpozJZpu2/",
    instagram: "https://www.instagram.com/paroemiagh?stkn=MWZidzFucHl1a21udw==",
    tiktok: "https://www.tiktok.com/@kadmarket.com"
};

const toUrl = (value) => {
    const text = String(value || "").trim();
    if (!text) return "";
    return /^https?:\/\//i.test(text) ? text : `https://${text}`;
};

const toWhatsapp = (value) => {
    const text = String(value || "").trim();
    if (!text) return "";
    if (/^https?:\/\//i.test(text)) return text;
    const digits = text.replace(/[^0-9]/g, "");
    return digits ? `https://wa.me/${digits}` : "";
};

function Footer() {

    const [site, setSite] = useState({});

    useEffect(() => {
        let cancelled = false;
        api.get("/settings/public")
            .then((response) => {
                if (!cancelled) {
                    setSite(response.data?.settings || response.data || {});
                }
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, []);

    const name = site.marketplace_name || "KAD Marketplace";

    const description =
        site.marketplace_description ||
        "Ghana's fastest growing online marketplace where buyers and sellers connect securely.";

    const facebook = toUrl(site.facebook) || DEFAULT_LINKS.facebook;
    const instagram = toUrl(site.instagram) || DEFAULT_LINKS.instagram;
    const tiktok = toUrl(site.tiktok) || DEFAULT_LINKS.tiktok;
    const xLink = toUrl(site.x);
    const whatsapp = toWhatsapp(site.whatsapp);

    return (

        <footer className="footer">

            <div className="footer-container">


                {/* =====================================================
                    ABOUT
                ===================================================== */}

                <div className="footer-about">

                    <h2>
                        {name}
                    </h2>

                    <p>
                        {description}
                    </p>

                    {site.business_address && (
                        <p className="footer-address">
                            {site.business_address}
                        </p>
                    )}


                    {/* =================================================
                        SOCIAL MEDIA
                    ================================================= */}

                    <div className="social-icons">

                        {/* Facebook */}

                        <a
                            href={facebook}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="KAD Marketplace on Facebook"
                            title="Facebook"
                        >
                            <FaFacebook />
                        </a>


                        {/* Instagram */}

                        <a
                            href={instagram}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="KAD Marketplace on Instagram"
                            title="Instagram"
                        >
                            <FaInstagram />
                        </a>


                        {/* TikTok */}

                        <a
                            href={tiktok}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="KAD Marketplace on TikTok"
                            title="TikTok"
                        >
                            <FaTiktok />
                        </a>


                        {/* LinkedIn */}

                        <a
                            href="https://www.linkedin.com/in/asante-daniel-0397a5371?utm_source=share_via&utm_content=profile&utm_medium=member_android"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="KAD Marketplace on LinkedIn"
                            title="LinkedIn"
                        >
                            <FaLinkedin />
                        </a>


                        {/* YouTube */}

                        <a
                            href="https://www.youtube.com/@kadmarket"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="KAD Marketplace on YouTube"
                            title="YouTube"
                        >
                            <FaYoutube />
                        </a>


                        {/* X and WhatsApp, only when set in Settings */}

                        {xLink && (
                            <a
                                href={xLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="KAD Marketplace on X"
                                title="X"
                            >
                                <FaXTwitter />
                            </a>
                        )}

                        {whatsapp && (
                            <a
                                href={whatsapp}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Chat with KAD Marketplace on WhatsApp"
                                title="WhatsApp"
                            >
                                <FaWhatsapp />
                            </a>
                        )}

                    </div>

                </div>


                {/* =====================================================
                    FOOTER LINKS
                ===================================================== */}

                <div className="footer-links">


                    {/* Marketplace */}

                    <div>

                        <h3>
                            Marketplace
                        </h3>

                        <Link to="/featured">
                            Featured
                        </Link>

                        <Link to="/trending">
                            Trending
                        </Link>

                        <Link to="/recommended">
                            Recommended
                        </Link>

                    </div>


                    {/* Company */}

                    <div>

                        <h3>
                            Company
                        </h3>

                        <Link to="/about">
                            About Us
                        </Link>

                        <Link to="/contact">
                            Contact Us
                        </Link>

                        <Link to="/privacy-policy">
                            Privacy Policy
                        </Link>

                    </div>


                </div>

            </div>


            {/* =========================================================
                SECURE PAYMENTS
            ========================================================= */}

            <div className="payment-section">

                <h3>
                    Secure Payments
                </h3>

                <div className="payments">

                    <span>
                        MTN MoMo
                    </span>

                    <span>
                        Telecel Cash
                    </span>

                    <span>
                        AirtelTigo Money
                    </span>

                    <FaCcVisa
                        aria-label="Visa"
                        title="Visa"
                    />

                    <FaCcMastercard
                        aria-label="Mastercard"
                        title="Mastercard"
                    />

                </div>

            </div>


            {/* =========================================================
                FOOTER BOTTOM
            ========================================================= */}

            <div className="footer-bottom">

                © {new Date().getFullYear()} {name}. All Rights Reserved.

            </div>


        </footer>

    );

}


export default Footer;