import { auth, db } from '../config/firebase';
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  signOut,
  updatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  sendEmailVerification
} from 'firebase/auth';
import { doc, setDoc, getDoc, updateDoc, collection, getDocs } from 'firebase/firestore';

// Login
export const login = async (email, password) => {
  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;
    
    // Fetch user role/details from Firestore
    const userDoc = await getDoc(doc(db, 'users', user.uid));
    
    if (userDoc.exists()) {
      const userData = userDoc.data();
      if (!userData.active) {
        await signOut(auth); // Force logout if blocked
        throw new Error('access-denied');
      }
      return { ...user, ...userData };
    }
    
    return user;
  } catch (error) {
    console.error("Login error:", error);
    throw error;
  }
};

// Send (or re-send) the e-mail verification link to the logged-in user
export const sendVerificationEmail = async (user = auth.currentUser) => {
  if (!user) throw new Error('No authenticated user');
  auth.languageCode = 'pt-BR';
  await sendEmailVerification(user);
};

// True only when the ID token (what the Firestore rules see) says the e-mail is verified.
export const hasVerifiedEmailToken = async (user = auth.currentUser) => {
  if (!user?.emailVerified) return false;
  const { claims } = await user.getIdTokenResult();
  // The cached token may predate the verification.
  if (!claims.email_verified) await user.getIdToken(true);
  return true;
};

// Re-read the account after the user clicked the verification link
export const refreshEmailVerification = async () => {
  const user = auth.currentUser;
  if (!user) return false;
  await user.reload();
  return hasVerifiedEmailToken(auth.currentUser);
};

// Register. Every new account is a regular user; admins are promoted in the Firebase console.
export const register = async (email, password, fullName, username) => {
  try {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;

    const userData = {
      uid: user.uid,
      email: email,
      fullName: fullName,
      username: (username || '').trim() || fullName.split(' ')[0] || email.split('@')[0],
      role: 'user',
      active: true,
      createdAt: new Date().toISOString()
    };

    // Save user details to Firestore
    await setDoc(doc(db, 'users', user.uid), userData);

    try {
      await sendVerificationEmail(user);
    } catch (error) {
      // The account exists; the user can re-send the link from the app.
      console.warn("Verification e-mail not sent:", error.code);
    }

    return { ...user, ...userData };
  } catch (error) {
    console.error("Registration error:", error);
    throw error;
  }
};

// Logout
export const logout = async () => {
  try {
    await signOut(auth);
  } catch (error) {
    console.error("Logout error:", error);
    throw error;
  }
};

// Get all users (Admin only ideally, but handled mostly client-side for now)
export const getAllUsers = async () => {
  try {
    const querySnapshot = await getDocs(collection(db, 'users'));
    return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } catch (error) {
    console.error("Error fetching users:", error);
    throw error;
  }
};

// Toggle user status (Admin only)
export const toggleUserStatus = async (uid, currentStatus) => {
  try {
    const userRef = doc(db, 'users', uid);
    await updateDoc(userRef, {
      active: !currentStatus
    });
  } catch (error) {
    console.error("Error toggling status:", error);
    throw error;
  }
};

// Update username
export const updateUsername = async (uid, newUsername) => {
  try {
    const userRef = doc(db, 'users', uid);
    await updateDoc(userRef, {
      username: newUsername
    });
  } catch (error) {
    console.error("Error updating username:", error);
    throw error;
  }
};

// Own password change from "Minha conta": proves the current password first.
export const changePasswordWithCurrent = async (user, currentPassword, newPassword) => {
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
  await updatePassword(user, newPassword);
};

// Send password reset email to any user (Admin action — no backend needed)
export const sendPasswordReset = async (email) => {
  try {
    await sendPasswordResetEmail(auth, email);
  } catch(error) {
    console.error("Error sending password reset:", error);
    throw error;
  }
};
