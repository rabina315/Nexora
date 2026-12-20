export type UserRole = 'candidate' | 'recruiter' | 'admin';

export type User = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AuthResponse = {
  success: boolean;
  data: {
    user: User;
    token: string;
  };
};

export type MeResponse = {
  success: boolean;
  data: {
    user: User;
  };
};
