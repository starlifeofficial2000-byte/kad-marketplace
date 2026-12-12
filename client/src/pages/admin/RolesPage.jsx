import { useEffect, useState } from "react";
import api from "../../config/axios";
import PermissionMatrix from "./PermissionMatrix";
import "./RolesPage.css";

function RolesPage() {

    const [roles, setRoles] = useState([]);

    const [loading, setLoading] = useState(true);

    const [selectedRole, setSelectedRole] = useState(null);

    const [showMatrix, setShowMatrix] = useState(false);

    const [name, setName] = useState("");

    const [description, setDescription] = useState("");

    const [creating, setCreating] = useState(false);

    const [editingRole, setEditingRole] = useState(null);


    /* =========================================
       LOAD ROLES
    ========================================= */

    useEffect(() => {

        loadRoles();

    }, []);


    const loadRoles = async () => {

        try {

            setLoading(true);

            const response = await api.get(
                "/roles"
            );


            console.log(
                "ROLES RESPONSE:",
                response.data
            );


            const rolesData =

                response.data?.roles ||

                response.data?.data ||

                [];


            setRoles(

                Array.isArray(rolesData)

                    ? rolesData

                    : []

            );

        }

        catch (error) {

            console.error(
                "LOAD ROLES ERROR:",
                error
            );


            alert(

                error.response?.data?.message ||

                "Unable to load roles."

            );

        }

        finally {

            setLoading(false);

        }

    };


    /* =========================================
       CREATE ROLE
    ========================================= */

    const startEdit = (role) => {
        setEditingRole(role);
        setName(role.name || "");
        setDescription(role.description || "");
        document.querySelector(".admin-content")?.scrollTo?.({ top: 0, behavior: "smooth" });
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const cancelEdit = () => {
        setEditingRole(null);
        setName("");
        setDescription("");
    };

    const saveRole = async () => {

        if (!editingRole) {
            return createRole();
        }

        if (!name.trim()) {
            alert("Role name is required.");
            return;
        }

        try {
            setCreating(true);

            await api.put(`/roles/${editingRole.id}`, {
                name: editingRole.isSystem ? editingRole.name : name.trim(),
                description: description.trim()
            });

            cancelEdit();
            await loadRoles();
            alert("Role updated successfully.");
        } catch (error) {
            console.error("UPDATE ROLE ERROR:", error);
            alert(error.response?.data?.message || "Unable to update role.");
        } finally {
            setCreating(false);
        }
    };

    const createRole = async () => {

        if (!name.trim()) {

            alert(
                "Role name is required."
            );

            return;

        }


        try {

            setCreating(true);


            await api.post(

                "/roles",

                {

                    name:
                        name.trim(),

                    description:
                        description.trim()

                }

            );


            setName("");

            setDescription("");


            await loadRoles();


            alert(
                "Role created successfully."
            );

        }

        catch (error) {

            console.error(
                "CREATE ROLE ERROR:",
                error
            );


            alert(

                error.response?.data?.message ||

                "Unable to create role."

            );

        }

        finally {

            setCreating(false);

        }

    };


    /* =========================================
       DELETE ROLE
    ========================================= */

    const deleteRole = async (role) => {

        if (role.isSystem) {

            alert(
                "System roles cannot be deleted."
            );

            return;

        }


        const confirmed = window.confirm(

            `Delete the role "${role.name}"?`

        );


        if (!confirmed) {

            return;

        }


        try {

            await api.delete(

                `/roles/${role.id}`

            );


            await loadRoles();


            alert(
                "Role deleted successfully."
            );

        }

        catch (error) {

            console.error(
                "DELETE ROLE ERROR:",
                error
            );


            alert(

                error.response?.data?.message ||

                "Unable to delete role."

            );

        }

    };


    /* =========================================
       OPEN PERMISSION MATRIX
    ========================================= */

    const openPermissions = (role) => {

        setSelectedRole(role);

        setShowMatrix(true);

    };


    /* =========================================
       CLOSE PERMISSION MATRIX
    ========================================= */

    const closePermissions = () => {

        setShowMatrix(false);

        setSelectedRole(null);

        loadRoles();

    };


    /* =========================================
       LOADING
    ========================================= */

    if (loading) {

        return (

            <div className="roles-loading">

                <h2>
                    Loading Roles...
                </h2>

            </div>

        );

    }


    return (

        <div className="roles-page">


            {/* =====================================
               HEADER
            ===================================== */}

            <div className="roles-header">

                <div>

                    <h1>
                        Role Management
                    </h1>

                    <p>
                        Create roles and assign permissions to administrators.
                    </p>

                </div>

            </div>


            {/* =====================================
               CREATE ROLE
            ===================================== */}

            <div className="create-role">

                <div className="role-input-group">

                    <label>
                        Role Name
                    </label>

                    <input

                        type="text"

                        placeholder="Example: Content Manager"

                        value={name}

                        disabled={Boolean(editingRole?.isSystem)}

                        title={editingRole?.isSystem ? "Built-in role names cannot be changed" : undefined}

                        onChange={(e) =>

                            setName(
                                e.target.value
                            )

                        }

                    />

                </div>


                <div className="role-input-group">

                    <label>
                        Description
                    </label>

                    <input

                        type="text"

                        placeholder="Describe the role"

                        value={description}

                        onChange={(e) =>

                            setDescription(
                                e.target.value
                            )

                        }

                    />

                </div>


                <button

                    className="create-role-btn"

                    onClick={saveRole}

                    disabled={creating}

                >

                    {

                        creating

                            ?

                            "Saving..."

                            :

                            editingRole
                                ? `Save Changes to ${editingRole.name}`
                                : "+ Create Role"

                    }

                </button>

                {editingRole && (
                    <button
                        type="button"
                        className="create-role-btn role-cancel-btn"
                        onClick={cancelEdit}
                        disabled={creating}
                    >
                        Cancel Edit
                    </button>
                )}

            </div>


            {/* =====================================
               ROLES TABLE
            ===================================== */}

            <div className="roles-table-wrapper">

                <table className="roles-table">

                    <thead>

                        <tr>

                            <th>
                                ID
                            </th>

                            <th>
                                Role
                            </th>

                            <th>
                                Description
                            </th>

                            <th>
                                Type
                            </th>

                            <th>
                                Permissions
                            </th>

                            <th>
                                Actions
                            </th>

                        </tr>

                    </thead>


                    <tbody>

                        {

                            roles.length === 0

                                ?

                                <tr>

                                    <td

                                        colSpan="6"

                                        style={{

                                            textAlign: "center",

                                            padding: "30px"

                                        }}

                                    >

                                        No roles found.

                                    </td>

                                </tr>

                                :

                                roles.map((role) => (

                                    <tr

                                        key={role.id}

                                    >

                                        <td>

                                            #{role.id}

                                        </td>


                                        <td>

                                            <strong>

                                                {role.name}

                                            </strong>

                                        </td>


                                        <td>

                                            {

                                                role.description ||

                                                "-"

                                            }

                                        </td>


                                        <td>

                                            {

                                                role.isSystem

                                                    ?

                                                    <span className="system-role">

                                                        System Role

                                                    </span>

                                                    :

                                                    <span className="custom-role">

                                                        Custom Role

                                                    </span>

                                            }

                                        </td>


                                        <td>

                                            <span className="permission-count">

                                                {

                                                    role.permissions?.length ||

                                                    0

                                                }

                                                {" "}
                                                Permissions

                                            </span>

                                        </td>


                                        <td>

                                            <button

                                                className="edit-btn"

                                                onClick={() =>

                                                    openPermissions(
                                                        role
                                                    )

                                                }

                                            >

                                                Manage Permissions

                                            </button>


                                            <button
                                                className="edit-btn role-edit-btn"
                                                onClick={() => startEdit(role)}
                                            >
                                                Edit
                                            </button>


                                            {

                                                !role.isSystem &&

                                                <button

                                                    className="delete-btn"

                                                    onClick={() =>

                                                        deleteRole(
                                                            role
                                                        )

                                                    }

                                                >

                                                    Delete

                                                </button>

                                            }

                                        </td>

                                    </tr>

                                ))

                        }

                    </tbody>

                </table>

            </div>


            {/* =====================================
               PERMISSION MATRIX
            ===================================== */}

            {

                showMatrix &&

                selectedRole && (

                    <PermissionMatrix

                        role={selectedRole}

                        close={closePermissions}

                    />

                )

            }


        </div>

    );

}


export default RolesPage;